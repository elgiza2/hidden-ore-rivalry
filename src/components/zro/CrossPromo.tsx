/** Rectangular cross-promo ad space for our other app, FIGGO Mine. */
import { uiText } from "@/factory/english";
export default function CrossPromo() {
  const open = () => {
    const url = "https://t.me/micaxabot?startapp=home";
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, "_blank");
  };
  return (
    <button
      type="button"
      onClick={open}
      className="pressable relative block w-full overflow-hidden rounded-[24px] text-start"
      aria-label="FIGGO Mine"
    >
      <img src="/figgo-promo.jpg" alt="FIGGO Mine" className="h-32 w-full object-cover" />
      <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
      <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4">
        <span>
          <span dir="ltr" className="block font-display text-xl font-extrabold text-white">
            FIGGO Mine
          </span>
          <span className="block text-xs font-bold text-white/85">
            {uiText("اجمع الشخصيات وعدّن NOT واسحب تلقائيًا")}
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-[#FFD60A] px-3 py-1.5 font-display text-xs font-extrabold text-black">
          {uiText("العب دلوقتي")}
        </span>
      </span>
      <span className="absolute end-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">
        {uiText("إعلان")}
      </span>
    </button>
  );
}
