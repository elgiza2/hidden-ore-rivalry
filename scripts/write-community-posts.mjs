import { mkdir, writeFile } from "node:fs/promises";

const APPS = {
  bo: {
    name: "Bo",
    bot: "Ceyominibot",
    icon: "/bo-icon.png",
    desc: "Bo GRAM mining community. Open the Mini App, mine with servers, and follow withdrawals.",
  },
  nile: {
    name: "Nile Mine",
    bot: "OrbitPawsBot",
    icon: "/factory/nile/icon.svg",
    desc: "Nile Mine community. Mine GRAM with river servers, invite friends, and follow paid withdrawals.",
  },
  sahara: {
    name: "Sahara Mine",
    bot: "Notmineriobot",
    icon: "/factory/sahara/icon.svg",
    desc: "Sahara Mine community. Mine GRAM with desert servers, join contests, and follow paid withdrawals.",
  },
  cedar: {
    name: "Cedar Mine",
    bot: "Adeyappbot",
    icon: "/factory/cedar/icon.svg",
    desc: "Cedar Mine community. Mine GRAM with highland servers, finish tasks, and follow paid withdrawals.",
  },
};

function posts(app) {
  const open = `https://t.me/${app.bot}?startapp=home`;
  const days = [
    [
      `أهلًا بيك في ${app.name}`,
      "عدّن GRAM من تيليجرام على طول: شغّل سيرفر التعدين واجمع كل يوم.",
      "التعدين مفتوح لكل الحسابات من غير رسوم تفعيل.",
      "ابدأ من الزر اللي تحت",
    ],
    [
      `البداية في ${app.name} 3 خطوات:`,
      "1. افتح التطبيق من الزر اللي تحت",
      "2. شغّل سيرفر البداية المجاني",
      "3. اجمع اللي اتعدّن وكمّل مهامك",
    ],
    [
      "سيرفر البداية مجاني وبيعدّن لك GRAM كل ساعة.",
      "ادخل كل فترة، اجمع اللي اتعدّن، وكبّر سيرفرك لما تقدر.",
    ],
    [
      `عندنا مستويات سيرفرات في ${app.name}.`,
      "كل ما السيرفر يكبر، التعدين بالساعة يزيد ومدة التخزين تطول.",
    ],
    ["التعدين بيتجمع لما تدخل وتضغط اجمع.", "لو التخزين امتلأ، السيرفر بيقف لحد ما تفضي المساحة."],
    [
      "تقدر تشاهد إعلانات بمكافأة.",
      "الإعلان بيتحسب لما تضغط على الإعلان نفسه.",
      "كل 1000 إعلان مضغوط = 0.3 GRAM، والهدف بيتكرر.",
    ],
    ["كل مهمة مكتملة بتضيف 0.001 GRAM.", "افتح المهمة، خلّصها، وبعدين اضغط تحقق."],
    ["كل صديق بيدخل من رابطك بيضيف لك 0.001 GRAM.", "ابعت الرابط وخلّي صحابك يبدأوا التعدين."],
    ["مسابقة الدعوات بتدور كل أسبوعين.", "الجوائز تصل إلى 10,000 GRAM لأول 10."],
    ["مسابقة الإعلانات كمان كل أسبوعين.", "الجوائز تصل إلى 10,000 GRAM."],
    ["اربط محفظة TON من صفحة المحفظة.", "السحب بيروح لنفس المحفظة بعد الطلب."],
    [`السحب في ${app.name} بلا حد أدنى.`, "أي مبلغ في رصيدك تقدر تطلبه."],
    [
      "كل سحب جديد عليه رسوم محفظة واضحة قبل الإرسال.",
      "المبلغ اللي بتدخله هو اللي بيتبعت على السلسلة.",
    ],
    [
      "Miner Pass تجميلي ومريح فقط.",
      "إطار ذهبي وتخزين أطول 24 ساعة.",
      "معدل التعدين نفسه ما بيتغيرش.",
    ],
    ["نصيحة: اجمع تعدينك قبل ما التخزين يمتلئ."],
    ["روتينك اليومي: اجمع التعدين، شاهد إعلان، خلّص مهمة، وبص على ترتيبك."],
    ["ترتيبك في المسابقة بيتحدث مع نشاطك.", "افتح صفحة المسابقات وشوف مكانك."],
    ["رابط الإحالة موجود في صفحة الأصدقاء."],
    [`كل سحب مدفوع بيتنشر في قناة إثبات السحب الخاصة بـ ${app.name}.`],
    [`تابع مجتمع ${app.name} عشان المسابقات والتحديثات.`],
    ["ما تشاركش بيانات محفظتك مع أي حد."],
    ["قربت ترقّي سيرفرك؟ قارن المعدلات في صفحة السيرفرات."],
    ["عداد الـ1000 إعلان ظاهر في الصفحة الرئيسية."],
    ["تقدر تعلن مهمتك لمدة 24 ساعة."],
    ["كل فترة مسابقة جديدة، والكل بيبدأ من الصفر."],
    ["المسابقة قربت تخلص. ادعُ صحابك وكمّل إعلاناتك."],
    ["سجل السحب في المحفظة بيعرض الحالة ورابط المعاملة."],
    ["الجوائز دايمًا مكتوبة تصل إلى 10,000 GRAM. مفيش وعد ربح مضمون."],
    [`لسه ما جربتش ${app.name}؟`, "افتح التطبيق، شغّل السيرفر، وابدأ التعدين النهارده."],
    [`شكرًا للي بيعدّنوا مع ${app.name}.`, "كمّلوا وادعوا صحابكم."],
  ];
  return days.map((lines, i) => ({
    day: i + 1,
    caption: [`<b>${lines[0]}</b>`, ...lines.slice(1)].join("\n"),
    open,
  }));
}

await mkdir("factory/posts", { recursive: true });
for (const [slug, app] of Object.entries(APPS)) {
  const lines = [
    `# ${app.name} — Community Posts (30 Days)`,
    "",
    `Channel description: ${app.desc}`,
    `Avatar: ${app.icon}`,
    "",
  ];
  for (const p of posts(app)) {
    lines.push(`## Day ${p.day}`, "", p.caption, "", `[Open App](${p.open})`, "");
  }
  const md = lines.join("\n");
  if (/[\u{1F300}-\u{1FAFF}]/u.test(md)) throw new Error(`${slug} posts contain emoji`);
  await writeFile(`factory/posts/${slug}-30.md`, md);
  await writeFile(`factory/posts/${slug}-channel.txt`, `${app.name}\n\n${app.desc}\n`);
}
console.log("wrote factory/posts");
