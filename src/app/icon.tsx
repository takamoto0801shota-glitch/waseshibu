import { ImageResponse } from "next/og";

export const size = { width: 192, height: 192 };
export const contentType = "image/png";

/**
 * ホーム「どうする？」と同系のタイトルグラデで、
 * 太くバランスの取れた A を SVG で描く（Satori の細字回避）。
 */
export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#070d1c",
          borderRadius: 42,
        }}
      >
        <svg
          width="192"
          height="192"
          viewBox="0 0 192 192"
          fill="none"
        >
          <defs>
            <linearGradient
              id="titleGrad"
              x1="28"
              y1="96"
              x2="164"
              y2="96"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#ffb703" />
              <stop offset="0.55" stopColor="#90e0ef" />
              <stop offset="1" stopColor="#00b4d8" />
            </linearGradient>
          </defs>
          {/* 太め・大きめの A（余白少なめ／ストローク厚め） */}
          <path
            fill="url(#titleGrad)"
            fillRule="evenodd"
            d="M96 16 L182 176 H132 L118 136 H74 L60 176 H10 L96 16 Z M96 64 L116 114 H76 Z"
          />
        </svg>
      </div>
    ),
    { ...size }
  );
}
