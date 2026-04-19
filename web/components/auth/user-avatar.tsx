"use client";

import { useState } from "react";

export function UserAvatar({
  image,
  initial,
  className = "h-8 w-8 text-xs",
}: {
  image: string | null;
  initial: string;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const showImg = image && !broken;

  return (
    <div
      className={
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-emerald-500 font-semibold text-white " +
        className
      }
    >
      {showImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
          referrerPolicy="no-referrer"
        />
      ) : (
        initial
      )}
    </div>
  );
}
