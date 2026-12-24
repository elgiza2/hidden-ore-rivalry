import { assertNoEmoji } from "./emoji";
import { getAppConfig, miniAppUrl } from "./runtime";
import type { AppConfig } from "./types";

export type CommunityPost = {
  day: number;
  title: string;
  captionHtml: string;
  buttonLabel: string;
  buttonUrl: string;
};

const BO_DAYS: { title: string; lines: (app: AppConfig) => string[] }[] = [
  {
    title: "التعريف بالتطبيق",
    lines: (a) => [
      `<b>أهلًا بيك في ${a.name}</b>`,
      "عدّن GRAM من تيليجرام على طول: شغّل سيرفر التعدين واجمع كل يوم.",
      a.verificationFeeTon > 0
        ? `وثّق الحساب مرة واحدة برسوم ${a.verificationFeeTon} TON، وبعدها التعدين يشتغل.`
        : "التعدين مفتوح لكل الحسابات من غير رسوم تفعيل.",
      "ابدأ من الزر اللي تحت",
    ],
  },
  {
    title: "إزاي تبدأ",
    lines: (a) => [
      `<b>البداية في ${a.name} 3 خطوات:</b>`,
      "1. افتح التطبيق من الزر اللي تحت",
      "2. شغّل سيرفر البداية المجاني",
      "3. اجمع اللي اتعدّن وكمّل مهامك",
      "بس كده، الباقي على السيرفر",
    ],
  },
  {
    title: "سيرفر البداية",
    lines: () => [
      "<b>سيرفر البداية مجاني وبيعدّن لك GRAM كل ساعة.</b>",
      "ادخل كل فترة، اجمع اللي اتعدّن، وكبّر سيرفرك لما تقدر.",
    ],
  },
  {
    title: "السيرفرات",
    lines: (a) => [
      `<b>عندنا مستويات سيرفرات في ${a.name}، من سيرفر البداية لحد أقوى سيرفر.</b>`,
      "كل ما السيرفر يكبر، التعدين بالساعة يزيد ومدة التخزين تطول.",
      "شوف المستويات في التطبيق",
    ],
  },
  {
    title: "الجمع",
    lines: () => [
      "<b>التعدين بيتجمع لما تدخل وتضغط اجمع.</b>",
      "لو التخزين امتلأ، السيرفر بيقف لحد ما تفضي المساحة.",
    ],
  },
  {
    title: "الإعلانات",
    lines: () => [
      "<b>تقدر تشاهد إعلانات بمكافأة.</b>",
      "الإعلان بيتحسب لما تضغط على الإعلان نفسه.",
      "كل 1000 إعلان مضغوط = 0.3 GRAM، والهدف بيتكرر.",
    ],
  },
  {
    title: "المهام",
    lines: () => [
      "<b>كل مهمة مكتملة بتضيف 0.001 GRAM.</b>",
      "افتح المهمة، خلّصها، وبعدين اضغط تحقق.",
    ],
  },
  {
    title: "الأصدقاء",
    lines: () => [
      "<b>كل صديق بيدخل من رابطك بيضيف لك 0.001 GRAM.</b>",
      "ابعت الرابط وخلّي صحابك يبدأوا التعدين.",
    ],
  },
  {
    title: "مسابقة الدعوات",
    lines: () => [
      "<b>مسابقة الدعوات بتدور كل أسبوعين.</b>",
      "الجوائز تصل إلى 10,000 GRAM لأول 10.",
      "ادعُ ناس حقيقية ونشطة.",
    ],
  },
  {
    title: "مسابقة الإعلانات",
    lines: () => [
      "<b>مسابقة الإعلانات كمان كل أسبوعين.</b>",
      "الترتيب بعدد الإعلانات المضغوطة والمتحقق منها.",
      "الجوائز تصل إلى 10,000 GRAM.",
    ],
  },
  {
    title: "المحفظة",
    lines: () => ["<b>اربط محفظة TON من صفحة المحفظة.</b>", "السحب بيروح لنفس المحفظة بعد الطلب."],
  },
  {
    title: "السحب",
    lines: (a) => [
      `<b>السحب في ${a.name} بلا حد أدنى.</b>`,
      "أي مبلغ في رصيدك تقدر تطلبه.",
      "السحب الصغير بيتبعت تلقائيًا، والمبالغ الأكبر بتستنى مراجعة.",
    ],
  },
  {
    title: "رسوم السحب",
    lines: (a) =>
      a.withdrawalFeeGram > 0
        ? [
            "<b>كل سحب جديد عليه رسوم محفظة واضحة قبل الإرسال.</b>",
            "المبلغ اللي بتدخله هو اللي بيتبعت على السلسلة.",
          ]
        : [
            "<b>السحب في التطبيق ده من غير رسوم سحب إضافية.</b>",
            "المبلغ اللي بتدخله هو اللي بيتبعت على السلسلة.",
          ],
  },
  {
    title: "Miner Pass",
    lines: () => [
      "<b>Miner Pass تجميلي ومريح فقط.</b>",
      "إطار ذهبي وتخزين أطول 24 ساعة.",
      "معدل التعدين نفسه ما بيتغيرش.",
    ],
  },
  {
    title: "التخزين",
    lines: () => [
      "<b>نصيحة: اجمع تعدينك قبل ما التخزين يمتلئ.</b>",
      "السيرفر الأكبر بيخزن لمدة أطول.",
    ],
  },
  {
    title: "الروتين",
    lines: () => ["<b>روتينك اليومي:</b>", "اجمع التعدين، شاهد إعلان، خلّص مهمة، وبص على ترتيبك."],
  },
  {
    title: "ترتيب المسابقة",
    lines: () => ["<b>ترتيبك في المسابقة بيتحدث مع نشاطك.</b>", "افتح صفحة المسابقات وشوف مكانك."],
  },
  {
    title: "مكافأة الإحالة",
    lines: () => ["<b>رابط الإحالة موجود في صفحة الأصدقاء.</b>", "كل دخول حقيقي من رابطك بيتسجل."],
  },
  {
    title: "قناة السحب",
    lines: (a) => [
      `<b>كل سحب مدفوع بيتنشر في قناة إثبات السحب الخاصة بـ ${a.name}.</b>`,
      "المنشور فيه المبلغ واسم المستخدم ورابط المعاملة.",
    ],
  },
  {
    title: "المجتمع",
    lines: (a) => [
      `<b>تابع مجتمع ${a.name} عشان المسابقات والتحديثات.</b>`,
      "المنشورات يومية وواضحة، والزر بيفتح التطبيق.",
    ],
  },
  {
    title: "الأمان",
    lines: () => [
      "<b>ما تشاركش بيانات محفظتك مع أي حد.</b>",
      "التطبيق بيطلب الدفع من محفظتك مباشرة على السلسلة.",
    ],
  },
  {
    title: "الترقية",
    lines: () => [
      "<b>قربت ترقّي سيرفرك؟</b>",
      "قارن المعدلات في صفحة السيرفرات واختار اللي يناسبك.",
    ],
  },
  {
    title: "العداد",
    lines: () => [
      "<b>عداد الـ1000 إعلان ظاهر في الصفحة الرئيسية.</b>",
      "كمّل لحد الهدف وخد المكافأة، وبعدين العداد يبدأ من جديد.",
    ],
  },
  {
    title: "المهام المدفوعة",
    lines: () => ["<b>تقدر تعلن مهمتك لمدة 24 ساعة.</b>", "المستخدمين بيشوفوها زي باقي المهام."],
  },
  {
    title: "الأسبوعين",
    lines: () => ["<b>كل فترة مسابقة جديدة، والكل بيبدأ من الصفر.</b>", "فرصتك من أول يوم."],
  },
  {
    title: "آخر أيام المسابقة",
    lines: () => ["<b>المسابقة قربت تخلص.</b>", "آخر دفعة: ادعُ صحابك وكمّل إعلاناتك."],
  },
  {
    title: "سجل السحب",
    lines: () => [
      "<b>سجل السحب في المحفظة بيعرض الحالة ورابط المعاملة.</b>",
      "راجع الحالة بعد كل طلب.",
    ],
  },
  {
    title: "الشفافية",
    lines: () => ["<b>الجوائز دايمًا مكتوبة تصل إلى 10,000 GRAM.</b>", "مفيش وعد ربح مضمون."],
  },
  {
    title: "الدعوة الأخيرة",
    lines: (a) => [
      `<b>لسه ما جربتش ${a.name}؟</b>`,
      "افتح التطبيق، شغّل السيرفر، وابدأ التعدين النهارده.",
    ],
  },
  {
    title: "شكرًا",
    lines: (a) => [`<b>شكرًا للي بيعدّنوا مع ${a.name}.</b>`, "كمّلوا وادعوا صحابكم."],
  },
];

const EN_DAYS: { title: string; lines: (app: AppConfig) => string[] }[] = [
  {
    title: "Welcome",
    lines: (a) => [
      `<b>Welcome to ${a.name}</b>`,
      "Mine GRAM in Telegram: start a mining server and claim every day.",
      a.verificationFeeTon > 0
        ? `Verify the account once with a ${a.verificationFeeTon} TON fee, then mining starts.`
        : "Mining is open for every account.",
      "Start with the button below.",
    ],
  },
  {
    title: "How to start",
    lines: (a) => [
      `<b>Start ${a.name} in 3 steps:</b>`,
      "1. Open the app from the button below",
      "2. Run the free starter server",
      "3. Claim mined GRAM and finish tasks",
    ],
  },
  {
    title: "Starter server",
    lines: () => [
      "<b>The starter server is free and mines GRAM every hour.</b>",
      "Open the app, claim what you mined, and upgrade when you can.",
    ],
  },
  {
    title: "Servers",
    lines: (a) => [
      `<b>${a.name} has server tiers, from the starter server to the top tier.</b>`,
      "Bigger servers mine more per hour and store GRAM for longer.",
    ],
  },
  {
    title: "Claim",
    lines: () => [
      "<b>Mined GRAM is claimed when you open the app and tap Claim.</b>",
      "If storage fills up, the server pauses until you claim.",
    ],
  },
  {
    title: "Ads",
    lines: () => [
      "<b>You can watch ads for a reward.</b>",
      "An ad counts when you tap the ad itself.",
      "Every 1000 clicked ads = 0.3 GRAM, and the goal repeats.",
    ],
  },
  {
    title: "Tasks",
    lines: () => [
      "<b>Each completed task adds 0.001 GRAM.</b>",
      "Open the task, finish it, then tap Verify.",
    ],
  },
  {
    title: "Friends",
    lines: () => [
      "<b>Each friend who joins from your link adds 0.001 GRAM.</b>",
      "Share the link and invite people to start mining.",
    ],
  },
  {
    title: "Invites contest",
    lines: () => [
      "<b>The invites contest runs every two weeks.</b>",
      "Prizes go up to 10,000 GRAM for the top 10.",
    ],
  },
  {
    title: "Ads contest",
    lines: () => [
      "<b>The ads contest also runs every two weeks.</b>",
      "Ranking uses clicked and verified ads.",
      "Prizes go up to 10,000 GRAM.",
    ],
  },
  {
    title: "Wallet",
    lines: () => [
      "<b>Connect a TON wallet from the Wallet page.</b>",
      "Withdrawals go to that same wallet.",
    ],
  },
  {
    title: "Withdrawals",
    lines: (a) => [
      `<b>${a.name} has no minimum withdrawal.</b>`,
      "You can request any amount in your balance.",
      "Small withdrawals send automatically. Larger amounts wait for review.",
    ],
  },
  {
    title: "Withdrawal fees",
    lines: (a) =>
      a.withdrawalFeeGram > 0
        ? [
            "<b>Each new withdrawal has a clear wallet fee before sending.</b>",
            "The amount you enter is the amount sent on chain.",
          ]
        : [
            "<b>This app has no extra withdrawal fee.</b>",
            "The amount you enter is the amount sent on chain.",
          ],
  },
  {
    title: "Miner Pass",
    lines: () => [
      "<b>Miner Pass is cosmetic and convenience only.</b>",
      "Gold frame and 24 hours of extra storage.",
      "The mining rate stays the same.",
    ],
  },
  {
    title: "Storage",
    lines: () => [
      "<b>Claim mined GRAM before storage fills up.</b>",
      "A bigger server stores GRAM for longer.",
    ],
  },
  {
    title: "Daily routine",
    lines: () => [
      "<b>Daily routine:</b>",
      "Claim mining, watch an ad, finish a task, and check your rank.",
    ],
  },
  {
    title: "Contest rank",
    lines: () => [
      "<b>Your contest rank updates with your activity.</b>",
      "Open Contests to see your place.",
    ],
  },
  {
    title: "Referral reward",
    lines: () => [
      "<b>Your referral link is on the Friends page.</b>",
      "Each real join from your link is counted.",
    ],
  },
  {
    title: "Proof channel",
    lines: (a) => [
      `<b>Every paid withdrawal is posted in the ${a.name} proof channel.</b>`,
      "The post shows the amount, username, and transaction link.",
    ],
  },
  {
    title: "Community",
    lines: (a) => [
      `<b>Follow the ${a.name} community for contests and updates.</b>`,
      "Posts are daily and clear, and the button opens the app.",
    ],
  },
  {
    title: "Safety",
    lines: () => [
      "<b>Never share your wallet details with anyone.</b>",
      "The app asks your wallet to pay on chain directly.",
    ],
  },
  {
    title: "Upgrade",
    lines: () => [
      "<b>Ready to upgrade your server?</b>",
      "Compare rates on the Servers page and pick the tier that fits.",
    ],
  },
  {
    title: "Ad counter",
    lines: () => [
      "<b>The 1000-ad counter is on the home page.</b>",
      "Reach the goal, take the reward, and the counter starts again.",
    ],
  },
  {
    title: "Paid tasks",
    lines: () => [
      "<b>You can list a task for 24 hours.</b>",
      "Players see it with the other tasks.",
    ],
  },
  {
    title: "New cycle",
    lines: () => ["<b>Each contest cycle starts from zero.</b>", "Your chance begins on day one."],
  },
  {
    title: "Contest ending",
    lines: () => ["<b>The contest is almost over.</b>", "Invite friends and finish your ads."],
  },
  {
    title: "Withdrawal history",
    lines: () => [
      "<b>Wallet history shows status and the transaction link.</b>",
      "Check the status after every request.",
    ],
  },
  {
    title: "Transparency",
    lines: () => [
      "<b>Prizes are always shown as up to 10,000 GRAM.</b>",
      "No guaranteed profit is promised.",
    ],
  },
  {
    title: "Last invite",
    lines: (a) => [
      `<b>Have you tried ${a.name} yet?</b>`,
      "Open the app, start the server, and begin mining today.",
    ],
  },
  {
    title: "Thanks",
    lines: (a) => [
      `<b>Thanks for mining with ${a.name}.</b>`,
      "Keep going and invite your friends.",
    ],
  },
];

function daysFor(app: AppConfig) {
  return app.slug === "bo" ? BO_DAYS : EN_DAYS;
}

export function communityPostsFor(app: AppConfig = getAppConfig()): CommunityPost[] {
  const buttonUrl = miniAppUrl("home", app.slug);
  return daysFor(app).map((d, i) => {
    const captionHtml = d.lines(app).join("\n");
    const post: CommunityPost = {
      day: i + 1,
      title: d.title,
      captionHtml,
      buttonLabel: "Open App",
      buttonUrl,
    };
    assertNoEmoji(post.captionHtml, `day ${post.day} caption`);
    assertNoEmoji(post.buttonLabel, `day ${post.day} button`);
    return post;
  });
}

export function communityPostForDay(day: number, app: AppConfig = getAppConfig()): CommunityPost {
  const posts = communityPostsFor(app);
  const idx = (((Math.trunc(day) - 1) % 30) + 30) % 30;
  return posts[idx]!;
}

export function communityPostMarkdown(app: AppConfig = getAppConfig()): string {
  const posts = communityPostsFor(app);
  const lines = [
    `# ${app.name} — Community Posts (30 Days)`,
    "",
    `Channel description: ${app.channelDescription}`,
    `Avatar: ${app.iconPath}`,
    "",
  ];
  for (const p of posts) {
    lines.push(
      `## Day ${p.day} — ${p.title}`,
      "",
      p.captionHtml,
      "",
      `[${p.buttonLabel}](${p.buttonUrl})`,
      "",
    );
  }
  const text = lines.join("\n");
  assertNoEmoji(text, "community markdown");
  return text;
}
