import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { AssetMark } from "@/components/BrandMarks";
import { FaqSections, LiveWhatsAppAction } from "@/components/FaqSections";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { LESSON_CHANGE_DEADLINE, NO_SHOW_FEE_CENTS, NOTICE_HOURS, SAME_DAY_RESCHEDULE_FEE_CENTS, formatMoney } from "@/lib/config";
import { HOMEWORK } from "@/lib/tutor";

export const metadata: Metadata = pageMetadata({
  title: "Questions before booking?",
  description: "Answers for anyone nervous about speaking, plus levels, booking, payment and changing a lesson.",
  path: "/faq/"
});

const lateFee = formatMoney(SAME_DAY_RESCHEDULE_FEE_CENTS);
const noShowFee = formatMoney(NO_SHOW_FEE_CENTS);
const notice = `${NOTICE_HOURS} hours`;

const faqSections = [
  {
    id: "nerves",
    title: "Feeling nervous",
    questions: [
      {
        question: "I’m nervous about speaking. Is that normal?",
        answer:
          "Yes, it’s very common to feel nervous when speaking a new language. We’ll take our time and go at a pace that feels comfortable for you."
      },
      {
        question: "What if I freeze and can’t say anything?",
        answer:
          "That’s okay. I’ll help you find the words, and we’ll take it one step at a time. There’s no rush."
      },
      {
        question: "What if I make a lot of mistakes?",
        answer:
          "Mistakes are a normal part of learning. I’ll help you with corrections while giving you space to speak and build confidence."
      },
      {
        question: "I’ve tried before and gave up. Will this be different?",
        answer:
          "We can talk about what was difficult before and find a way of learning that suits you. You’ll have someone to practise with, ask questions and guide you along the way."
      }
    ]
  },
  {
    id: "lessons",
    title: "In the lesson",
    questions: [
      {
        question: "What happens in a lesson?",
        answer:
          "We practise speaking Portuguese through conversation. You can bring a topic or question, or I’ll have something ready. I’ll help with vocabulary, pronunciation and grammar as we go."
      },
      {
        question: "What if we run out of things to talk about?",
        answer:
          "I’ll have topics and activities ready, so you don’t need to worry about keeping the conversation going."
      },
      {
        question: "Will you speak only Portuguese? I won’t understand.",
        answer:
          "We can use English whenever you need it and gradually use more Portuguese as you feel ready."
      },
      {
        question: "Do I need to prepare anything?",
        answer:
          "No preparation is needed. You’re welcome to bring a question or something you’d like to practise."
      },
      {
        question: "Is there homework?",
        answer: HOMEWORK
          ? "Only if you’d like it. Open a sheet from its lesson under Past lessons in Your lessons. Do it online for feedback from me, or print it. It’s fine if you don’t have time."
          : "Only if you’d like it. We can choose something to practise between lessons."
      }
    ]
  },
  {
    id: "levels",
    title: "Level and language",
    questions: [
      {
        question: "What level do I need to be?",
        answer:
          "All levels are welcome, including complete beginners. We’ll start with what you know and what you’d like to learn."
      },
      {
        question: "Am I too old to start?",
        answer:
          "No, you’re welcome to start at any age. We’ll work at your pace and focus on what you’d like to use Portuguese for."
      },
      {
        question: "How long until I can hold a conversation?",
        answer:
          "It depends on your starting point and how much you practise. We’ll begin with simple conversations and build from there."
      },
      {
        question: "Can I use the Portuguese I already know?",
        answer:
          "Of course. Whatever variety you’ve learned, we’ll build on it and work on the pronunciation, vocabulary and conversations that help you most."
      },
      {
        question: "Can explanations be in English?",
        answer:
          "Yes. I can explain things in English, Portuguese or a mix of both, whichever helps you most."
      }
    ]
  },
  {
    id: "location",
    title: "Online or in Porto",
    questions: [
      {
        question: "Where do lessons take place?",
        answer:
          "Online or in person in Porto. You choose when you book."
      },
      {
        question: "What do I need for an online lesson?",
        answer:
          "You’ll need an internet connection and a phone, tablet or computer with a camera and microphone. Open your Google Meet link from Your lessons. Headphones can help you hear more clearly."
      },
      {
        question: "Do online lessons work as well as in person?",
        answer:
          "Online lessons offer the same personal attention and speaking practice. Choose whichever feels more comfortable and convenient for you."
      }
    ]
  },
  {
    id: "booking",
    title: "Booking",
    questions: [
      {
        question: "How do I book a lesson?",
        answer:
          "Go to the booking page, choose a lesson and a time, then add your details. You can review everything before confirming."
      },
      {
        question: "What happens after I book?",
        answer:
          "You’ll receive an email with your lesson details, an invitation to add it to your calendar, and a link to change or cancel your booking."
      },
      {
        id: "booking-notice",
        question: "How far ahead do I need to book?",
        answer: `At least ${notice} before the lesson starts. For a lesson at 10:00 on Tuesday, book by 20:00 on Monday.`
      },
      {
        question: "Which time zone are the times in?",
        answer:
          "Online lessons show in your own time zone, and lessons in Porto show in Porto time. The calendar always says which time it’s using."
      },
      {
        question: "Do I have to commit to a block of lessons?",
        answer:
          "No. You can book one lesson or keep the same time each week. There’s no block of lessons to pay for in advance."
      }
    ]
  },
  {
    id: "payment",
    title: "Payment",
    questions: [
      {
        question: "How do I pay?",
        answer:
          "You’ll securely save a card when you book. Nothing is charged at booking. Your card is charged automatically at the end of each lesson."
      },
      {
        question: "How much does a lesson cost?",
        answer:
          "You can find prices on the lessons page. You’ll also see the price when you book, before you confirm."
      },
      {
        question: "What if a trial isn’t for me?",
        answer: "Then you don’t need to continue. There’s no obligation to book another lesson."
      }
    ]
  },
  {
    id: "rescheduling",
    title: "Changing a lesson",
    questions: [
      {
        id: "notice-rule",
        question: `What is the ${NOTICE_HOURS}-hour rule?`,
        answer: `Book at least ${notice} ahead. Changing or cancelling is free with that much notice. For a lesson at 10:00 on Tuesday, that means by 20:00 on Monday. After that, changing or cancelling costs ${lateFee}.`
      },
      {
        id: "how-change",
        question: "How do I change or cancel a lesson?",
        answer: `Sign in on the booking page and open the lesson in Your lessons, or use the link in your confirmation email. Change or cancel it at least ${notice} before it starts and there’s no charge.`
      },
      {
        id: "late-change",
        question: `What if my lesson is less than ${notice} away?`,
        answer: [
          `If you cancel with less than ${notice}’ notice, you’re charged ${lateFee} instead of the lesson price.`,
          `If you change your lesson with less than ${notice}’ notice, you’re charged ${lateFee} when you confirm the change. You pay for the lesson after it takes place.`,
          `${LESSON_CHANGE_DEADLINE} The late change fee applies once per lesson.`
        ]
      },
      {
        id: "no-show",
        question: "What if I don’t turn up?",
        answer: `If I record your lesson as a no-show, you’ll be charged ${noShowFee} instead of the lesson price. Any earlier late change fee still applies.`
      },
      {
        id: "stop-weekly",
        question: "What if I need to stop for a while?",
        answer:
          `You can stop your weekly lessons from your calendar and choose which future lessons to keep or cancel. A lesson less than ${notice} away stays booked unless you cancel it separately. You’re welcome to book again whenever you’re ready.`
      }
    ]
  }
];

export default function FAQPage() {
  return (
    <>
      <SiteHeader currentPage="faq" />

      <main className="faq-page" id="main-content">
        <section className="faq-hero" aria-labelledby="faq-title">
          <h1 id="faq-title">Questions<br /><span className="display-second-line">before booking?</span></h1>
          <AssetMark asset="/visuals/v2-splats/faq-answers-splat-v2.svg" className="faq-hero__mark" lands priority />
        </section>

        <section className="faq-reference" aria-label="Frequently asked questions">
          <FaqSections
            indexMark={<AssetMark asset="/visuals/v2-splats/faq-answers-splat-v2.svg" className="faq-index__answer-index" lands />}
            sections={faqSections}
          />
        </section>

        <section className="faq-contact">
          <p className="eyebrow">Not sure yet?</p>
          <h2>Ask me before you book.</h2>
          <div className="faq-contact__actions">
            <LiveWhatsAppAction className="button button--coral button--compact">
              Message on WhatsApp<span className="visually-hidden"> (opens in a new tab)</span>
            </LiveWhatsAppAction>
            <Link className="button button--outline button--compact" href="/book/?view=book" prefetch={false}>
              Book a lesson
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
