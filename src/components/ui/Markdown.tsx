"use client";

import { createContext, memo, useContext, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { PhotoDialog } from "./PhotoDialog";

const InsideLink = createContext(false);

export const Markdown = memo(function Markdown({ content }: { content: string }) {
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);
  return (
    <div className="markdown-body">
      <ReactMarkdown
        components={{
          a: ({ href, title, children, className }) => (
            <InsideLink.Provider value>
              <a href={href} title={title} className={className}>{children}</a>
            </InsideLink.Provider>
          ),
          img: function Picture({ src, alt, title, width, height, className }) {
            const local = typeof src === "string" && src.startsWith("/uploads/") && !src.includes("?");
            const linked = useContext(InsideLink);
            const image = (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={local ? src + "?thumb=1" : src} alt={alt ?? ""} title={title}
                width={width} height={height} className={className} loading="lazy" decoding="async"/>
            );
            if (!local || linked) return image;
            return <button className="photo-open" type="button" aria-label={"查看原图 " + (alt ?? "")}
              aria-haspopup="dialog" onClick={() => setPreview({ src, alt: alt || "公告图片" })}>{image}</button>;
          },
        }}
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeSanitize]}
      >
        {content}
      </ReactMarkdown>
      {preview && <PhotoDialog {...preview} onClose={() => setPreview(null)}/>}
    </div>
  );
});
