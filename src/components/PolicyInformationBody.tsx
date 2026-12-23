import {
  CONTACT_WHATSAPP_NUMBER,
  DEFAULT_CONTACT_EMAIL,
  DEFAULT_PORTO_ADDRESS,
  formatPriceCents,
  LESSON_CHANGE_DEADLINE,
  NO_SHOW_FEE_CENTS,
  NOTICE_HOURS,
  SAME_DAY_RESCHEDULE_FEE_CENTS,
  whatsappUrlFor,
} from "@/lib/config";

export type PolicyInformationValues = {
  minimumNoticeHours: number;
  sameDayFeeCents: number;
  noShowFeeCents: number;
  contactEmail: string;
  contactWhatsapp: string;
  portoAddress: string;
};

export function PolicyInformationBody({ values }: { values: PolicyInformationValues }) {
  const noticeHours = values.minimumNoticeHours;
  const lateFee = formatPriceCents(values.sameDayFeeCents);
  const noShowFee = formatPriceCents(values.noShowFeeCents);
  const contactEmail = values.contactEmail;
  const contactWhatsapp = values.contactWhatsapp;
  const whatsappUrl = whatsappUrlFor(contactWhatsapp);
  const address = values.portoAddress;

  return (
    <div className="policy-information" data-nosnippet="">
      <h2 id="booking" tabIndex={-1}>Booking</h2>
      <p>Book at least {noticeHours} hours ahead. Choose your lessons and check the price before confirming.</p>

      <h2>Payments</h2>
      <ul>
        <li>No payment is taken when you book.</li>
        <li><strong>Automatic payment.</strong> Securely save a card to confirm your booking. Stripe charges it at the end of each lesson and collects any fees automatically.</li>
        <li>Each weekly lesson is paid separately. Prepaid bookings follow the rules shown in your calendar.</li>
      </ul>

      <h2 id="change-booking" tabIndex={-1}>Changes</h2>
      <p>{LESSON_CHANGE_DEADLINE}</p>
      <ul>
        <li><strong>{noticeHours} hours or more before:</strong> free.</li>
        <li><strong>Less than {noticeHours} hours before, or during the lesson:</strong> {lateFee} once per lesson, charged to your saved card when you confirm the change or cancellation.</li>
        <li>If you change a lesson, its price is charged after it takes place. If you cancel, there is no lesson charge.</li>
        <li><strong>No-show:</strong> {noShowFee} instead of the lesson price if recorded by Inês. Any earlier {lateFee} late change fee still applies.</li>
        <li>If Inês changes or cancels a lesson, there is no late change fee.</li>
      </ul>
      <p>
        Ongoing lessons repeat until you stop them in your calendar. Any lesson less than {noticeHours} hours away stays booked.
      </p>

      <h2>Your rights</h2>
      <p>
        After booking online, you have 14 days to cancel the contract, or longer where the law requires.
        Email Inês your name and booking reference; she handles these requests personally.
      </p>
      <p>
        Where this legal right applies, there is no {lateFee} late change fee. Any refund you are legally owed
        is due within 14 days of your notice.
      </p>
      <p>
        Your legal rights still apply. <a href="https://cicap.pt/">CICAP, Porto’s consumer arbitration centre</a>, can help with eligible consumer disputes.
      </p>
      <p>
        <strong>Your teacher.</strong> Inês Dias Baía, sole trader trading as Português com a Inês. NIF 248899945.
        Contact address: {address}.
      </p>
      <p>
        <strong>Contact.</strong> <a href={`mailto:${contactEmail}`}>{contactEmail}</a> or
        {" "}<a href={whatsappUrl} target="_blank" rel="noreferrer">{contactWhatsapp} (WhatsApp)</a> for
        bookings, payments, refunds, complaints or privacy requests.
      </p>

      <h2 id="privacy" tabIndex={-1}>Privacy</h2>
      <p>
        Inês is responsible for your personal information. Agreeing to this notice does not give permission
        for marketing or optional data use.
      </p>
      <ul>
        <li><strong>What we need.</strong> Online booking needs your name, email, sign-in details, time zone and booking history for your account, lessons and booking messages. Your phone number, notes and NIF are optional. If you give a NIF, it goes on the receipts Inês issues through Portal das Finanças. For online lessons we ask which country you live in, because the tax on your receipts depends on it, and keep it with the date you said it and the country your internet connection was in at the time, as evidence for those receipts.</li>
        <li><strong>Why.</strong> To provide lessons under our contract, meet financial record-keeping laws and prevent misuse or handle disputes (our legitimate interests).</li>
        <li><strong>How long.</strong> Account and booking records, with any homework, any paintings and any notes Inês keeps about you, stay until you ask Inês to close your account or delete them. Financial records normally stay for 10 years under Portuguese tax law. Records needed for unpaid fees or disputes may stay until resolved. These duties can limit deletion.</li>
        <li><strong>Who helps us.</strong> Cloudflare hosts the site and records; Resend sends emails; Google handles optional sign-in, email and online lesson meetings; Stripe handles payments; Claude, an AI made by Anthropic, helps with homework and Inês’s notes when she uses it. We never store full card details.</li>
        {/* Whether or not they are switched on: what was kept stays kept, and this page can be read without asking. */}
        <li><strong>Homework.</strong> Inês can use Anthropic’s Claude to read lesson-note photos and prepare homework, which she checks before sharing. When you submit online, short answers are checked against her answer key and written answers may be sent to Anthropic for suggested feedback. Inês checks and approves all marks before you receive them, and she gets an email saying you have sent your homework, without your answers. Keep personal details out of your answers. The site keeps lesson notes, sheets, saved answers, your latest submission and feedback with your account; it does not keep the photos used to prepare homework. Your work is visible to you and Inês.</li>
        <li><strong>Paintings.</strong> If you paint your own picture of an expression, it stays with your account, where you and Inês can see it, until you paint it again or take it down.</li>
        <li><strong>Inês’s notes.</strong> Inês can keep notes about you and your learning, such as why you’re learning, your work or interests, and what to practise next. She types, photographs or speaks them. Cloudflare turns her speech into text, and the recording isn’t kept. Claude sorts these notes, along with her lesson notes, into a short profile, which helps plan your lessons and prepare your homework. The notes, photos and profile stay with your account until she deletes them or you ask her to. Earlier versions of the profile are kept for up to 30 days, so she can undo a change. None of this shows in your account, but you can ask Inês for a copy.</li>
        <li><strong>Your embrulho.</strong> At the end of the year Inês can make you a small page from the words and expressions in her lesson notes, at a link with your first name on it. Anyone with the link can open it, so it never says when or where your lessons are. Ask her any time and she’ll take it down.</li>
        <li><strong>Claude.</strong> Anthropic does not use homework or notes to train its models by default and keeps them only for a limited time, longer where safety or the law requires. Read <a href="https://privacy.anthropic.com/">Anthropic’s Privacy Center</a>.</li>
        <li><strong>Browser storage.</strong> Used for sign-in, security, checkout and your saved preferences. No advertising analytics.</li>
        <li>
          <strong>Data abroad.</strong> Providers may handle data outside the European Economic Area (EEA), including the US.
          Their terms explain EU adequacy decisions (including the EU–US Data Privacy Framework) and EU standard
          contractual clauses where applicable. Read the safeguards: <a href="https://www.cloudflare.com/cloudflare-customer-dpa/">Cloudflare</a>,
          {" "}<a href="https://resend.com/legal/dpa">Resend</a>, <a href="https://policies.google.com/privacy/frameworks?hl=en">Google</a>,
          {" "}<a href="https://stripe.com/privacy">Stripe</a> and <a href="https://privacy.anthropic.com/">Anthropic</a>. Ask Inês for copies.
        </li>
        <li><strong>Your data rights.</strong> Contact Inês to access, correct, delete or transfer your data, limit its use or object to it. You can also complain to <a href="https://www.cnpd.pt/">CNPD</a>, Portugal’s data protection authority.</li>
      </ul>
    </div>
  );
}

const staticPolicyValues: PolicyInformationValues = {
  minimumNoticeHours: NOTICE_HOURS,
  sameDayFeeCents: SAME_DAY_RESCHEDULE_FEE_CENTS,
  noShowFeeCents: NO_SHOW_FEE_CENTS,
  contactEmail: DEFAULT_CONTACT_EMAIL,
  contactWhatsapp: CONTACT_WHATSAPP_NUMBER,
  portoAddress: DEFAULT_PORTO_ADDRESS,
};

/** Server-rendered fallback for /book when JavaScript is turned off. */
export function PolicyNoscriptFallback() {
  return (
    <noscript>
      <section className="policy-information-fallback" id="terms-privacy" aria-labelledby="terms-privacy-title">
        <h2 id="terms-privacy-title">Terms &amp; privacy</h2>
        <PolicyInformationBody values={staticPolicyValues} />
      </section>
    </noscript>
  );
}
