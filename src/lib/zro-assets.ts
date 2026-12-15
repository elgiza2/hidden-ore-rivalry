// Every picture the GRAM Miner app uses, in one place.
import bolt from "@/assets/zro/bolt.png";
import energyBox from "@/assets/zro/energy-box.png";
import gift from "@/assets/zro/gift.png";
import gramCoin from "@/assets/zro/gram-coin.png";
import season from "@/assets/zro/season.png";
import wallet from "@/assets/zro/wallet.png";
import serverS0 from "@/assets/servers/s0.svg";
import serverS1 from "@/assets/servers/s1.svg";
import serverS2 from "@/assets/servers/s2.svg";
import serverS3 from "@/assets/servers/s3.svg";
import serverS4 from "@/assets/servers/s4.svg";

export const GRAM_ICON = gramCoin;
export const WALLET_ICON = wallet;
export const GIFT = gift;
/** One tall gradient illustration per mining server tier (original marks). */
export const SERVER_IMAGES: Record<string, string> = {
  s0: serverS0, s1: serverS1, s2: serverS2, s3: serverS3, s4: serverS4,
};

/** Bottom-nav icons: the original glossy 3D pictures. */
export const NAV_ITEMS = [
  { to: "/", label: "التعدين", icon: bolt },
  { to: "/servers", label: "السيرفرات", icon: energyBox },
  { to: "/contests", label: "المسابقات", icon: gift },
  { to: "/rewards", label: "الأصدقاء", icon: season },
  { to: "/wallet", label: "المحفظة", icon: wallet },
] as const;

/** Every app image, so the welcome screen can download and cache them up front. */
export const ALL_IMAGES: string[] = [gramCoin, wallet, gift, bolt, energyBox, season, serverS0, serverS1, serverS2, serverS3, serverS4];
