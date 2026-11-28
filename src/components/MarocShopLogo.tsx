import { useId } from "react";

type MarocShopLogoProps = {
	className?: string;
};

/**
 * Modern Moroccan zellige-inspired SVG emblem and wordmark for MarocShop.
 */
export function MarocShopLogo({
	className = "h-8 w-auto",
}: MarocShopLogoProps) {
	const uid = useId().replace(/:/g, "");
	const bgGradId = `marocshop-bg-${uid}`;
	const goldGradId = `marocshop-gold-${uid}`;

	return (
		<svg
			aria-label="MarocShop"
			className={className}
			fill="none"
			role="img"
			viewBox="0 0 168 36"
			xmlns="http://www.w3.org/2000/svg"
		>
			<defs>
				<linearGradient
					gradientUnits="userSpaceOnUse"
					id={bgGradId}
					x1="2"
					x2="34"
					y1="2"
					y2="34"
				>
					<stop offset="0%" stopColor="#163e36" />
					<stop offset="55%" stopColor="#1f594c" />
					<stop offset="100%" stopColor="#29705e" />
				</linearGradient>
				<linearGradient
					gradientUnits="userSpaceOnUse"
					id={goldGradId}
					x1="14"
					x2="22"
					y1="12"
					y2="24"
				>
					<stop offset="0%" stopColor="#fbbf24" />
					<stop offset="100%" stopColor="#d97706" />
				</linearGradient>
			</defs>

			{/* Rounded emblem tile */}
			<rect
				fill={`url(#${bgGradId})`}
				height="32"
				rx="9"
				width="32"
				x="2"
				y="2"
			/>
			<rect
				height="31"
				rx="8.5"
				stroke="rgba(255,255,255,0.22)"
				strokeWidth="1"
				width="31"
				x="2.5"
				y="2.5"
			/>

			{/* Geometric 8-pointed Moroccan zellige star (Rub el Hizb) */}
			<rect
				height="13"
				rx="2"
				stroke="#faf8f3"
				strokeLinejoin="round"
				strokeWidth="1.6"
				width="13"
				x="11.5"
				y="11.5"
			/>
			<rect
				height="13"
				rx="2"
				stroke="#faf8f3"
				strokeLinejoin="round"
				strokeWidth="1.6"
				transform="rotate(45 18 18)"
				width="13"
				x="11.5"
				y="11.5"
			/>

			{/* Warm Taliouine saffron-gold center diamond */}
			<path
				d="M18 13.5L22.5 18L18 22.5L13.5 18Z"
				fill={`url(#${goldGradId})`}
			/>

			{/* Crisp modern wordmark */}
			<text
				fill="#132a25"
				fontFamily="'Manrope', ui-sans-serif, system-ui, sans-serif"
				fontSize="19.5"
				fontWeight="800"
				letterSpacing="-0.03em"
				x="43"
				y="24.5"
			>
				Maroc
				<tspan fill="#1f6354">Shop</tspan>
			</text>
		</svg>
	);
}
