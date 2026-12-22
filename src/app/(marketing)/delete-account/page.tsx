import Link from "next/link";
import { Mail, Shield } from "lucide-react";
import { DeleteAccountButton } from "./delete-account-button";

export const metadata = {
  title: "Delete your iTicket account",
  description: "How to delete your iTicket account and the data linked to it.",
};

const SUPPORT_EMAIL = "support@iticket.info";
const MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Delete my iTicket account")}&body=${encodeURIComponent("Please delete my iTicket account and the data linked to it.\n\nAccount email: ")}`;

const en = {
  badge: "Account",
  titleA: "Delete your ",
  titleB: "account",
  intro: "You can delete your iTicket account and the personal data linked to it at any time. This applies to accounts created in the iTicket app (Android and iPhone) and on www.iticket.info.",
  stepsTitle: "How to delete your account",
  steps: [
    "In the iTicket app: sign in, open Profile and tap \"Delete account\".",
    "On the website: sign in at www.iticket.info, come back to this page and press \"Delete my account\" below.",
    `By email: write to ${SUPPORT_EMAIL} from the email address of your account with the subject "Delete my iTicket account". We may reply to confirm it is you, and we delete the account within 30 days.`,
    "Deleting in the app or on the website happens straight away and cannot be undone. Organizer accounts are closed through support.",
  ],
  web: {
    title: "Delete my account now",
    body: "You need to be signed in on this website with the account you want to delete.",
    button: "Delete my account",
    confirm: "Delete your iTicket account permanently? This cannot be undone.",
    signIn: "Sign in",
    signInBody: "Please sign in first, then come back to this page.",
    done: "Your account has been deleted and you have been signed out.",
    failed: `Could not delete the account right now. Please try again or email ${SUPPORT_EMAIL}.`,
  },
  emailButton: "Email us instead",
  deletedTitle: "What we delete",
  deleted: [
    "Your account and sign-in details (name, email address, phone number, password and linked Google or Facebook sign-in).",
    "Your profile, favourites, notification settings and device notification tokens.",
    "Guest lists you host and private-event access granted to your account.",
  ],
  keptTitle: "What we keep, and for how long",
  kept: [
    "Records of paid orders and payments (amount, date, event, order reference and the email on the order) are kept for as long as the law requires for accounting, tax and fraud prevention, and are then deleted.",
    "Tickets you already bought no longer show in the app once the account is deleted. The ticket emails you received stay valid for entry.",
  ],
  organizerTitle: "Organizers and attendee data",
  organizer: "If an event organizer collected your details for their event using iTicket, they control that data. Please contact the organizer first; we will help them handle your request.",
  footer: "Last updated: December 2026 · iTicket, a OneStone Ads platform",
  privacy: "Privacy policy",
};

const ar: typeof en = {
  badge: "الحساب",
  titleA: "حذف ",
  titleB: "حسابك",
  intro: "يمكنك في أي وقت حذف حسابك في iTicket والبيانات الشخصية المرتبطة به. ينطبق ذلك على الحسابات التي أُنشئت في تطبيق iTicket (أندرويد وآيفون) وفي موقع www.iticket.info.",
  stepsTitle: "كيفية حذف حسابك",
  steps: [
    "في تطبيق iTicket: سجّل الدخول، وافتح الملف الشخصي، واضغط \"حذف الحساب\".",
    "في الموقع: سجّل الدخول في www.iticket.info، ثم عد إلى هذه الصفحة واضغط \"احذف حسابي\" أدناه.",
    `بالبريد: راسلنا على ${SUPPORT_EMAIL} من بريد حسابك بعنوان "Delete my iTicket account". قد نراسلك للتأكد من هويتك، ونحذف الحساب خلال 30 يومًا.`,
    "الحذف من التطبيق أو الموقع يتم فورًا ولا يمكن التراجع عنه. تُغلق حسابات المنظمين عبر الدعم.",
  ],
  web: {
    title: "احذف حسابي الآن",
    body: "يجب أن تكون مسجلاً الدخول في هذا الموقع بالحساب الذي تريد حذفه.",
    button: "احذف حسابي",
    confirm: "هل تريد حذف حسابك في iTicket نهائيًا؟ لا يمكن التراجع عن ذلك.",
    signIn: "تسجيل الدخول",
    signInBody: "يرجى تسجيل الدخول أولاً ثم العودة إلى هذه الصفحة.",
    done: "تم حذف حسابك وتسجيل خروجك.",
    failed: `تعذر حذف الحساب الآن. حاول مرة أخرى أو راسلنا على ${SUPPORT_EMAIL}.`,
  },
  emailButton: "أو راسلنا بالبريد",
  deletedTitle: "ما الذي نحذفه",
  deleted: [
    "حسابك وبيانات تسجيل الدخول (الاسم والبريد الإلكتروني ورقم الهاتف وكلمة المرور وتسجيل الدخول المرتبط بجوجل أو فيسبوك).",
    "ملفك الشخصي والمفضلة وإعدادات الإشعارات ورموز إشعارات الجهاز.",
    "قوائم الضيوف التي تستضيفها وصلاحيات الفعاليات الخاصة الممنوحة لحسابك.",
  ],
  keptTitle: "ما الذي نحتفظ به ولأي مدة",
  kept: [
    "نحتفظ بسجلات الطلبات والمدفوعات (المبلغ والتاريخ والفعالية ورقم الطلب والبريد المسجل على الطلب) للمدة التي يفرضها القانون لأغراض المحاسبة والضرائب ومنع الاحتيال، ثم نحذفها.",
    "لن تظهر التذاكر التي اشتريتها في التطبيق بعد حذف الحساب، لكن رسائل التذاكر التي وصلتك بالبريد تبقى صالحة للدخول.",
  ],
  organizerTitle: "المنظمون وبيانات الحضور",
  organizer: "إذا جمع منظم فعالية بياناتك لفعاليته باستخدام iTicket، فهو المسؤول عنها. يرجى التواصل مع المنظم أولاً، وسنساعده في تنفيذ طلبك.",
  footer: "آخر تحديث: ديسمبر ٢٠٢٦ · iTicket، منصة ون ستون للإعلان",
  privacy: "سياسة الخصوصية",
};

export default async function DeleteAccountPage({ searchParams }: { searchParams: Promise<{ locale?: string }> }) {
  const isAr = (await searchParams).locale === "ar";
  const t = isAr ? ar : en;
  return (
    <div className="bg-[#f6f7fb] text-slate-900 min-h-screen" dir={isAr ? "rtl" : "ltr"}>
      <section className="relative px-4 pt-24 pb-12 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(124,58,237,0.08),transparent_70%)] pointer-events-none" />
        <div className="relative mx-auto max-w-3xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-[10px] font-black uppercase tracking-[0.25em] text-slate-600">
            <Shield className="h-3.5 w-3.5 text-purple-400" />
            {t.badge}
          </div>
          <h1 className="text-4xl font-black tracking-tighter text-slate-900 sm:text-5xl leading-none">
            {t.titleA}
            <span className="bg-[linear-gradient(110deg,#2563eb,45%,#7c3aed,55%,#db2777)] bg-clip-text text-transparent">{t.titleB}</span>
          </h1>
          <p className="mt-6 text-base text-slate-600 leading-relaxed max-w-2xl mx-auto font-medium">{t.intro}</p>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 pb-24 sm:px-6">
        <div className="space-y-8 rounded-2xl border border-slate-200 bg-white p-8 shadow-xl">
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-slate-900">{t.stepsTitle}</h2>
            <ol className="list-decimal space-y-2 ps-5 text-sm leading-7 text-slate-600">
              {t.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
            <DeleteAccountButton labels={t.web} locale={isAr ? "ar" : "en"} />
            <a href={MAILTO} className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">
              <Mail className="h-4 w-4" />
              {t.emailButton}
            </a>
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-6">
            <h2 className="text-xl font-bold text-slate-900">{t.deletedTitle}</h2>
            <ul className="list-disc space-y-2 ps-5 text-sm leading-7 text-slate-600">
              {t.deleted.map((s) => <li key={s}>{s}</li>)}
            </ul>
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-6">
            <h2 className="text-xl font-bold text-slate-900">{t.keptTitle}</h2>
            <ul className="list-disc space-y-2 ps-5 text-sm leading-7 text-slate-600">
              {t.kept.map((s) => <li key={s}>{s}</li>)}
            </ul>
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-6">
            <h2 className="text-xl font-bold text-slate-900">{t.organizerTitle}</h2>
            <p className="text-sm leading-7 text-slate-600">{t.organizer}</p>
          </div>
        </div>

        <p className="text-center text-xs text-slate-500 mt-8">
          {t.footer} ·{" "}
          <Link href={`/privacy-policy?locale=${isAr ? "ar" : "en"}`} className="font-semibold text-purple-500 hover:text-purple-400">{t.privacy}</Link>
          {" · "}
          <Link href={`/delete-account?locale=${isAr ? "en" : "ar"}`} className="font-semibold text-purple-500 hover:text-purple-400">{isAr ? "English" : "العربية"}</Link>
        </p>
      </section>
    </div>
  );
}
