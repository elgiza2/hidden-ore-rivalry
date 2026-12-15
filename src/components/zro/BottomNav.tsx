import { Link, useRouterState } from "@tanstack/react-router";
import { Pickaxe, Server, Trophy, Users, Wallet } from "lucide-react";

const NAV_ITEMS = [
  { to: "/", label: "التعدين", icon: Pickaxe },
  { to: "/servers", label: "السيرفرات", icon: Server },
  { to: "/contests", label: "المسابقات", icon: Trophy },
  { to: "/rewards", label: "الأصدقاء", icon: Users },
  { to: "/wallet", label: "المحفظة", icon: Wallet },
] as const;

export default function BottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (pathname === "/welcome") return null;
  return (
    <nav className="pb-tg-safe pointer-events-none fixed inset-x-0 bottom-0 z-[400000] px-4">
      <div className="surface-strong pointer-events-auto mx-auto flex max-w-[430px] items-stretch justify-between rounded-[26px] px-1.5 py-2">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.to || (item.to === "/servers" && pathname === "/store");
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="pressable flex flex-1 flex-col items-center gap-1 py-0.5"
            >
              <Icon
                className={`h-6 w-6 transition-transform ${active ? "scale-110 text-accent" : "text-muted-foreground"}`}
                strokeWidth={active ? 2.4 : 2}
              />
              <span className={`font-display text-[10px] leading-none ${active ? "font-bold text-foreground" : "text-muted-foreground"}`}>
                {item.label}
              </span>
              <span className={`h-[3px] w-2 rounded-full ${active ? "bg-accent" : "bg-transparent"}`} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
