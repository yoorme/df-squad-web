import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-server";
import { ok, fail, ApiError, withErrorHandler } from "@/lib/api";
import { getSiteSettings, buildUsername } from "@/lib/site-settings";
import { rateLimit } from "@/lib/rate-limit";
import { readJsonObject } from "@/lib/json-body";
import bcrypt from "bcryptjs";

// bcrypt 输入上限 72 字节，超长部分会被静默截断，直接拒绝更安全
const PASSWORD_MAX_BYTES = 72;
const LOGIN_PASSWORD_MAX_BYTES = 4096;
const MAX_TAG_IDS = 100;

function assertPasswordStrength(password: string) {
  if (password.length < 6) throw new ApiError("密码至少 6 位");
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) {
    throw new ApiError("密码过长（最多 72 字节）");
  }
}

function parseTagIds(value: unknown, label: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_TAG_IDS ||
      !value.every(id => typeof id === "string" && id.trim() && id.length <= 128 && !id.includes("\0"))) {
    throw new ApiError(`${label}格式错误`);
  }
  return value;
}

async function validateTagIds(
  tx: Prisma.TransactionClient,
  model: "ability" | "duty" | "operator",
  ids: string[]
): Promise<string[]> {
  const uniqueIds = [...new Set(ids)];
  let count = 0;
  if (model === "ability") {
    count = await tx.ability.count({ where: { id: { in: uniqueIds }, disabled: false } });
  } else if (model === "duty") {
    count = await tx.duty.count({ where: { id: { in: uniqueIds }, disabled: false } });
  } else {
    count = await tx.operator.count({ where: { id: { in: uniqueIds }, disabled: false } });
  }
  if (count !== uniqueIds.length) throw new ApiError("包含无效或已禁用的标签");
  return uniqueIds;
}

// 获取当前用户信息
export const GET = withErrorHandler(async () => {
  const user = await requireUser();
  const [detail, settings] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        username: true,
        nickname: true,
        role: true,
        createdAt: true,
        abilities: { include: { ability: true } },
        duties: { include: { duty: true } },
        operators: { include: { operator: true } },
      },
    }),
    getSiteSettings(),
  ]);
  if (!detail) return fail("用户不存在", 404);

  return ok({
    id: detail.id,
    username: detail.username,
    nickname: detail.nickname,
    role: detail.role,
    createdAt: detail.createdAt,
    // 战队前缀（昵称编辑时的输入框前缀展示与 session 用户名同步用）
    teamPrefix: settings.teamPrefix,
    abilities: detail.abilities.map((ua) => ua.ability),
    duties: detail.duties.map((ud) => ud.duty),
    operators: detail.operators.map((uo) => uo.operator),
  });
});

// 更新个人信息
export const PATCH = withErrorHandler(async (req: NextRequest) => {
  const user = await requireUser();
  const body = await readJsonObject(req);
  const { nickname, password, oldPassword } = body;
  const abilityIds = parseTagIds(body.abilityIds, "能力");
  const dutyIds = parseTagIds(body.dutyIds, "职责");
  const operatorIds = parseTagIds(body.operatorIds, "擅长干员");
  if (nickname !== undefined && typeof nickname !== "string") throw new ApiError("昵称格式错误");
  if (password !== undefined && password !== null && typeof password !== "string") {
    throw new ApiError("新密码格式错误");
  }

  // 修改密码必须在服务端校验旧密码（仅靠前端校验可被绕过，会话被盗即可改密）
  const changingPassword = password !== undefined && password !== null && password !== "";
  let newHash: string | undefined;
  if (changingPassword) {
    if (typeof oldPassword !== "string" || !oldPassword) throw new ApiError("请输入当前密码");
    if (Buffer.byteLength(oldPassword, "utf8") > LOGIN_PASSWORD_MAX_BYTES) {
      throw new ApiError("当前密码不正确");
    }
    // 与 /api/me/verify-password 共用同一限流桶：
    // 否则会话被盗后，攻击者可绕过该校验接口，直接在这里无限次爆破当前密码
    const rl = rateLimit(`verify-pwd:${user.id}`, 5, 60_000);
    if (!rl.success) throw new ApiError("尝试过于频繁，请稍后再试", 429);
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id, tokenVersion: user.tokenVersion, disabled: false },
      select: { passwordHash: true },
    });
    if (!dbUser?.passwordHash) throw new ApiError("当前密码不正确");
    const valid = await bcrypt.compare(String(oldPassword), dbUser.passwordHash);
    if (!valid) throw new ApiError("当前密码不正确");
    assertPasswordStrength(password);
    // 在事务外计算，写入时再检查本次验证对应的账号版本。
    newHash = await bcrypt.hash(password, 10);
  }

  // 事务内的校验错误以 ApiError 抛出，由外层 catch 统一转为 fail 响应
  // （事务回调内的 return fail() 只会退出回调，不会中止 handler，导致校验被跳过）
  const teamPrefix = nickname === undefined ? "" : (await getSiteSettings()).teamPrefix;
  try {
    await prisma.$transaction(async (tx) => {
      // 修改昵称（同时更新用户名）
      if (nickname !== undefined) {
        const trimmed = nickname.trim();
        if (!trimmed) throw new ApiError("昵称不能为空");
        if ([...trimmed].length > 16) throw new ApiError("昵称最多 16 个字符");
        if (teamPrefix && trimmed.startsWith(teamPrefix)) {
          throw new ApiError(`昵称无需包含「${teamPrefix}」前缀`);
        }
        const newUsername = buildUsername(trimmed, teamPrefix);
        if (newUsername !== user.name) {
          const existing = await tx.user.findUnique({ where: { username: newUsername } });
          if (existing && existing.id !== user.id) throw new ApiError("该昵称已被使用");
        }
        await tx.user.update({
          where: { id: user.id },
          data: { nickname: trimmed, username: newUsername },
        });
      }

      // 修改密码（旧密码已在事务前校验）；tokenVersion +1 使 App 登录令牌失效
      if (newHash) {
        const changed = await tx.user.updateMany({
          where: { id: user.id, tokenVersion: user.tokenVersion, disabled: false },
          data: { passwordHash: newHash, tokenVersion: { increment: 1 } },
        });
        if (!changed.count) throw new ApiError("账号状态已变更，请重新登录", 409);
        // 同时停用该账号的推送设备：令牌失效后 App 收到 401 只能清本地会话，
        // 无法调用解绑接口（需要有效令牌），若不处理会继续向该设备推送旧账号通知。
        // App 重新登录后会幂等重报绑定（enabled 置回 true），因此可自愈。
        await tx.device.updateMany({
          where: { userId: user.id },
          data: { enabled: false },
        });
      }

      // 更新能力
      if (abilityIds !== undefined) {
        const validAbilityIds = await validateTagIds(tx, "ability", abilityIds);
        await tx.userAbility.deleteMany({ where: { userId: user.id } });
        if (validAbilityIds.length > 0) {
          await tx.userAbility.createMany({
            data: validAbilityIds.map((abilityId: string) => ({ userId: user.id, abilityId })),
          });
        }
      }

      // 更新职责
      if (dutyIds !== undefined) {
        const validDutyIds = await validateTagIds(tx, "duty", dutyIds);
        await tx.userDuty.deleteMany({ where: { userId: user.id } });
        if (validDutyIds.length > 0) {
          await tx.userDuty.createMany({
            data: validDutyIds.map((dutyId: string) => ({ userId: user.id, dutyId })),
          });
        }
      }

      // 更新干员
      if (operatorIds !== undefined) {
        const validOperatorIds = await validateTagIds(tx, "operator", operatorIds);
        await tx.userOperator.deleteMany({ where: { userId: user.id } });
        if (validOperatorIds.length > 0) {
          await tx.userOperator.createMany({
            data: validOperatorIds.map((operatorId: string) => ({
              userId: user.id,
              operatorId,
            })),
          });
        }
      }
    });
  } catch (e) {
    if (e instanceof ApiError) return fail(e.message, e.status);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return fail("该昵称已被使用", 409);
    }
    throw e; // 未知错误交由 withErrorHandler 处理
  }

  return ok({ success: true });
});
