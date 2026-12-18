import { formatPriceCents } from "@/lib/booking-api";
import { lessonProducts } from "@/lib/lesson-products";
import { noticeCutoffExample, type LiveSiteConfig } from "@/lib/live-config";
import { HOMEWORK, LESSON_AREA } from "@/lib/tutor";

export type Answer = {
  id: string;
  question: string;
  answer: string;
  keywords: string;
  link?: { href: string; label: string };
};
export type Topic = { id: string; title: string; questions: Answer[] };

const prices = { href: "/lessons", label: "See lessons and prices" };
const calendar = { href: "/book/?view=lessons", label: "Your lessons" };
const practice = { href: "/approach#coffee", label: "Try a little Portuguese" };
const times = { href: "/book/?view=book", label: "See times" };

export function topics(live: LiveSiteConfig): Topic[] {
  const hours = live.minimumNoticeHours;
  const notice = `${hours} ${hours === 1 ? "hour" : "hours"}`;
  const fee = hours && live.sameDayFeeCents ? formatPriceCents(live.sameDayFeeCents) : "";
  const cutoff = noticeCutoffExample(hours);
  const [trial, single, long] = lessonProducts.map((product) => {
    const type = live.lessonTypes.find((item) => item.id === product.id);
    return { price: type ? formatPriceCents(type.price_cents) : product.price, mins: type?.duration_minutes ?? product.durationMinutes };
  });
  const priceAnswer = `Your first ${trial.mins === 60 ? "hour" : `${trial.mins} minutes`} ${trial.mins === 60 ? "is" : "are"} ${trial.price}. After that, it’s ${single.price} for ${single.mins} minutes or ${long.price} for ${long.mins} minutes.`;
  return [
    { id: "nerves", title: "Getting started", questions: [
      { id: "nervous", question: "Is it normal to feel nervous?",
        answer: "Yes. We can start with a little Portuguese and do the rest in English.",
        keywords: "scared shy anxious anxiety embarrassed worried speaking confidence", link: prices },
      { id: "stuck", question: "What if I get stuck?",
        answer: "Say it in English, or give me a word or two. I’ll help you finish the sentence.",
        keywords: "freeze frozen can’t say speak anything forget words silence blank nervous" },
      { id: "mistakes", question: "Will you correct my mistakes?",
        answer: "Yes. If a word comes out wrong, I’ll say it back and we’ll try it together.",
        keywords: "grammar afraid wrong errors pronunciation" },
      { id: "restart", question: "I gave up last time. Can we try something different?",
        answer: "Of course. Tell me what put you off. That’s a good place for us to start.",
        keywords: "tried before restart again quit returning stopped" }
    ] },
    { id: "lessons", title: "In a lesson", questions: [
      { id: "lesson", question: "What happens in a lesson?",
        answer: "We talk in Portuguese. If a word, a sound or a bit of grammar trips you up, we’ll stop and try it together.",
        keywords: "conversation teaching lesson like pronunciation vocab practise speaking practice", link: practice },
      { id: "quiet", question: "What if we run out of things to say?",
        answer: "That’s my bit to worry about. I’ll have a question or an activity ready.",
        keywords: "quiet shy nothing topics talk conversation silence", link: practice },
      { id: "speak", question: "Will you only speak Portuguese?",
        answer: "No. We can switch to English whenever you need a hand.",
        keywords: "understand language english worried", link: practice },
      { id: "prepare", question: "Do I need to prepare anything?",
        answer: "No. I’ll have something ready. If there’s a question you’ve been saving up, we can start there.",
        keywords: "bring preparation first time before lesson topic prepare conversation", link: prices },
      { id: "homework", question: "Is there homework?",
        answer: HOMEWORK ? "Only if you’d like some. You’ll find it under Past lessons. You can do it online or print it." : "Only if you’d like some. We can pick one small thing to practise between lessons.",
        keywords: "home work exercise practice studying task" }
    ] },
    { id: "levels", title: "Your Portuguese", questions: [
      { id: "beginner", question: "Can I start from scratch?",
        answer: "Yes. You can learn your very first words with me. If you already speak some Portuguese, we’ll start there.",
        keywords: "level beginner complete absolute new zero fluent advanced know nothing", link: prices },
      { id: "age", question: "Am I too old to start?",
        answer: "No. You’re welcome at any age.",
        keywords: "ages adult older age", link: practice },
      { id: "chat", question: "How soon will I be able to chat?",
        answer: "We’ll start talking in the first lesson. How soon it feels easy depends on what you know and how often you practise.",
        keywords: "how long until conversation fluent speak time fluency weeks months" },
      { id: "brazil", question: "I’ve learnt Brazilian Portuguese. Can I use it?",
        answer: "Of course. I teach European Portuguese, and we’ll use what you know. I’ll point out where things sound different here.",
        keywords: "variety portugal dialect accent already know language brazilian brazil europe", link: practice },
      { id: "english", question: "Can you explain things in English?",
        answer: "Yes. Sometimes a quick explanation in English is all you need.",
        keywords: "grammar language understand mixture" }
    ] },
    { id: "location", title: "Online or in Porto", questions: [
      { id: "where", question: "Where do we meet?",
        answer: `Online on Google Meet, or at a café in ${LESSON_AREA}’s arts district. You choose when you book.`,
        keywords: "where porto location area neighbourhood address place in person face to face cafe cedofeita meet venue", link: times },
      { id: "equipment", question: "What do I need for an online lesson?",
        answer: "An internet connection and a phone, tablet or computer with a camera and microphone. Your Google Meet link is in Your lessons.",
        keywords: "join google meet link zoom device camera laptop equipment online", link: calendar },
      { id: "different", question: "Is an online lesson any different?",
        answer: "We’ll still talk one to one, just as we would across a café table. Choose whichever suits you.",
        keywords: "online work well in person better same group private" }
    ] },
    { id: "booking", title: "Booking", questions: [
      { id: "book", question: "How do I book?",
        answer: "Choose a lesson, where to meet and a time. Sign in or create an account, then check the details before you confirm.",
        keywords: "booking reserve appointment available availability calendar slots schedule register signup account", link: times },
      { id: "after", question: "What happens after I book?",
        answer: "You’ll get an email with your lesson details, a calendar invite and a link to move or cancel.",
        keywords: "confirmation email invite link after booking", link: calendar },
      { id: "notice", question: "How far ahead do I need to book?",
        answer: hours ? `At least ${notice} ahead. For Tuesday at 10:00, book ${cutoff}.` : "You can book right up to the start if a time is free.",
        keywords: "notice booking soon today tomorrow same day advance last minute deadline", link: times },
      { id: "zone", question: "Which time zone do you use?",
        answer: "Online lessons show in your local time. For in-person lessons you’ll see Porto time. Look beside the times on the calendar.",
        keywords: "timezone clock country abroad london portugal uk" },
      { id: "weekly", question: "Can I book just one lesson?",
        answer: "Yes. Book one whenever you like, or keep the same time each week. There’s no block to pay for upfront.",
        keywords: "commit commitment weekly recurring regular package block single subscription one off", link: times }
    ] },
    { id: "payment", title: "Prices and payment", questions: [
      { id: "pay", question: "When do I pay?",
        answer: "Save a card when you book. You pay nothing then. Your card is charged automatically at the end of each lesson.",
        keywords: "pay payment credit debit card upfront when charged billing automatically how pay", link: times },
      { id: "price", question: "How much is a lesson?",
        answer: priceAnswer,
        keywords: "price prices how much cost rate trial first lesson euro rates length long duration hour money fees", link: prices },
      { id: "trial", question: "Do I have to carry on after the trial?",
        answer: "No. Try the hour and see how you feel. It’s fine to leave it there.",
        keywords: "trial commitment obligation continue another pay again", link: prices }
    ] },
    { id: "rescheduling", title: "Changes and cancellations", questions: [
      { id: "rule", question: hours ? `What’s the ${hours}-hour rule?` : "When can I book or change a lesson?",
        answer: hours ? `Book at least ${notice} ahead. Move or cancel for free with that much notice. For Tuesday at 10:00, do it ${cutoff}.${fee ? ` Later changes cost ${fee}.` : ""}` : "You can book until the start and change or cancel for free.",
        keywords: "deadline notice rule hours free cancellation" },
      { id: "move", question: "How do I move or cancel a lesson?",
        answer: `Open the lesson in Your lessons or use the link in your confirmation email. ${fee ? `It’s free with at least ${notice}’ notice.` : "There’s no charge."}`,
        keywords: "reschedule change time move cancel cancellation rearrange edit email change booking", link: calendar },
      { id: "late", question: "Can I cancel or move a lesson at short notice?",
        answer: fee ? `Yes, right up to the end of your lesson, even if it’s started.|Cancel with less than ${notice}’ notice and you pay ${fee} instead of the lesson price.|Move it and you pay ${fee} when you confirm, then the lesson price after we meet. The late change fee applies once per lesson.` : "Yes, right up to the end of your lesson, even if it’s started. There’s no charge.",
        keywords: "cancel late tonight today tomorrow same day less than last minute sick emergency charge late fee penalty" },
      { id: "miss", question: "What if I miss a lesson?",
        answer: `If I mark it as missed, you pay ${formatPriceCents(live.noShowFeeCents)} instead of the lesson price.${fee ? " Any earlier late change fee still applies." : ""}`,
        keywords: "no show noshow don’t turn up absent forget late miss fee" },
      { id: "stop", question: "Can I stop my weekly lessons?",
        answer: `Yes. In your calendar, stop the weekly booking and choose which lessons to keep.${hours ? ` If one starts in less than ${notice}, it stays booked unless you cancel it separately.` : ""}`,
        keywords: "break weekly pause holiday away regular recurring stop series cancel block", link: calendar }
    ] }
  ];
}

function words(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f’']/g, "").split(/[^a-z0-9€]+/).filter(Boolean);
}

const stop = new Set(words("is do can could would have to you and with does me in if we are will at what the about lesson lessons before it for your my am or there how of that an on as be need im"));

export function searchAnswers(all: Answer[], query: string) {
  const phrase = words(query).join(" ");
  const terms = words(query).filter((word) => word.length > 1 && !stop.has(word));
  if (!terms.length) return all;
  const results = all.map((item) => {
    const title = words(item.question);
    const tags = words(item.keywords);
    const body = words(item.answer);
    let count = 0;
    let score = 0;
    for (const term of terms) {
      const weight = title.includes(term) ? 10 : tags.includes(term) ? 8
        : title.some((word) => word.startsWith(term)) ? 6 : tags.some((word) => word.startsWith(term)) ? 5
        : body.includes(term) ? 2 : 0;
      if (weight) count++;
      score += weight;
    }
    const length = /how long|length/.test(phrase);
    if (item.id === "price" && (/how much|price|cost|duration/.test(phrase) || (length && /lesson|trial|class/.test(phrase)))) score += 14;
    if (length || phrase.includes("how soon")) {
      if (item.id === "chat" && /chat|speak|fluent|conversation/.test(phrase)) score += 18;
      if (item.id === "notice" && /before|notice|ahead/.test(phrase)) score += 18;
    }
    return { item, score: score + count * 4, count };
  });
  const best = Math.max(0, ...results.map((result) => result.count));
  return results.filter(({ count }) => count >= Math.max(1, best === terms.length ? best : best - 1))
    .sort((a, b) => b.score - a.score).map(({ item }) => item);
}
