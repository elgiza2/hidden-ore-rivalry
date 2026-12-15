// Every picture the GRAM Miner app uses, in one place.
import bolt from "@/assets/zro/bolt.png";
import energyBox from "@/assets/zro/energy-box.png";
import gift from "@/assets/zro/gift.png";
import gramCoin from "@/assets/zro/gram-coin.png";
import season from "@/assets/zro/season.png";
import wallet from "@/assets/zro/wallet.png";

export const GRAM_ICON = gramCoin;
export const WALLET_ICON = wallet;
export const GIFT = gift;

/** Bottom-nav icons: the original glossy 3D pictures. */
export const NAV_ITEMS = [
  { to: "/", label: "التعدين", icon: bolt },
  { to: "/servers", label: "السيرفرات", icon: energyBox },
  { to: "/contests", label: "المسابقات", icon: gift },
  { to: "/rewards", label: "الأصدقاء", icon: season },
  { to: "/wallet", label: "المحفظة", icon: wallet },
] as const;

/** Every app image, so the welcome screen can download and cache them up front. */
export const ALL_IMAGES: string[] = [gramCoin, wallet, gift, bolt, energyBox, season];
