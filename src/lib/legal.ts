/**
 * The Terms and the Privacy Policy, shown at /terms and /privacy.
 *
 * DRAFT. Fill in LEGAL_DETAILS and have a lawyer check the text. Until
 * `approved` is true, and every detail is filled in, both pages carry a draft
 * notice and the sign-in page doesn't say that people agree to them.
 *
 * Keep the text true to the app: when the app starts to collect something new,
 * uses a new outside service or shows data to more people, change it here too.
 */
export const LEGAL_DETAILS = {
  approved: false,
  effectiveDate: "",       // "26 January 2027"
  operator: "",            // full legal name of the company that runs Tankonomics
  address: "",             // its registered office
  contactEmail: "",        // for general and privacy questions
  grievanceOfficer: "",    // a named person
  grievanceEmail: "",
  courts: "",              // "Mumbai"
};

export type LegalSection = { id: string; title: string; body: (string | string[])[] };
export type LegalDocument = { path: string; title: string; summary: string; sections: LegalSection[] };

const d = LEGAL_DETAILS;
const or = (value: string, label: string) => value || `[${label}]`;

export const LEGAL_READY = d.approved && Object.values(d).every(Boolean);

const operator = or(d.operator, "company name");
const address = or(d.address, "registered office");
const contact = or(d.contactEmail, "contact email");
const officer = or(d.grievanceOfficer, "Grievance Officer’s name");
const officerEmail = or(d.grievanceEmail, "grievance email");

const grievance = (id: string): LegalSection => ({
  id,
  title: "Complaints and the Grievance Officer",
  body: [
    "You can report posts, comments, forum topics, jobs, events, surveys, company pages and members from their page. You get a reference and a date for our answer. For anything else, or if you’re unhappy with a decision, write to our Grievance Officer.",
    [`Name: ${officer}`, `Email: ${officerEmail}`, `Address: ${operator}, ${address}`],
    "Tell us who you are, what the complaint is about, and the link to the page if there is one. We acknowledge complaints within 24 hours and settle them within 7 days. Requests to remove unlawful content are dealt with within 36 hours, and intimate or impersonating images of you within 2 hours.",
  ],
});

export const PRIVACY: LegalDocument = {
  path: "/privacy",
  title: "Privacy Policy",
  summary: "What Tankonomics collects, who sees it, and what you can ask us to do with it.",
  sections: [
    {
      id: "who",
      title: "Who we are",
      body: [
        `Tankonomics is a professional network for the tank and terminal industry. It’s run by ${operator}, ${address} (“we”, “us”). We decide how your personal data is used here. For privacy questions, write to ${contact}.`,
      ],
    },
    {
      id: "collect",
      title: "What we collect",
      body: [
        "Most of it is what you give us:",
        [
          "Account: your name, email address and photo. If you sign in with Google, Microsoft, Facebook or Apple, we receive these from them. If you use a password, Google’s sign-in service stores it in protected form and we never see it.",
          "Profile: job title, company, industry segment, a short bio, skills, badges and links to your other pages.",
          "Blueprint, if you make one: your career record, including work history, education and skills. It can also hold your mobile number, address, date of birth, age, marital status and dependents.",
          "What you do here: posts, comments, forum topics, group posts, survey answers, likes, events you attend or want a reminder for, jobs you save or apply for, connections, follows, blocks, endorsements and recommendations.",
          "Messages you send to other members.",
          "Company page claims, with your reason for the claim, and reports you make about content.",
        ],
        "Some of it is recorded as you use the site:",
        [
          "Profile views. If your profile visibility is on, a member whose profile you open can see your name, job title, photo and when you viewed it. If it’s off, nothing is recorded.",
          "Technical records such as IP address, browser and time of request, which our hosting provider logs to run and protect the service.",
        ],
        "We don’t use advertising trackers or analytics cookies. Your browser stores what’s needed to keep you signed in, and copies of some lists so that pages open faster.",
      ],
    },
    {
      id: "use",
      title: "Why we use it",
      body: [
        [
          "To open your account, review new sign-ups and keep you signed in.",
          "To show your profile and what you publish to other members.",
          "To run connections, messages, groups, events, surveys and jobs.",
          "To suggest jobs that may suit your Blueprint. A score helps our team, and a person decides which suggestions are sent.",
          "To send alerts in the app, and by email for some of them.",
          "To check claims to company pages, deal with reports and stop misuse.",
          "To meet legal duties.",
        ],
        "We use your data because you agreed to it when you joined, or where the law allows or requires it. We don’t sell personal data.",
      ],
    },
    {
      id: "see",
      title: "Who can see what",
      body: [
        [
          "Members with an approved account can see your profile, your recommendations and endorsements, the events you attend, and what you publish for everyone. Your email address isn’t shown on your profile.",
          "Posts you share with connections only are shown to your connections, and group posts to the members of that group.",
          "Your Blueprint, with its personal details, can be read only by you and our administrators.",
          "When you apply for a job, the person who posted it receives your name and the message you wrote.",
          "Messages can be read in the app only by the two people in the conversation. The few people who run our database could reach them if a legal or safety duty required it.",
          "When you like a post, its author may be told that it was you, and others see the count. In groups, and when you like a member or company page, a record of who liked it can be read by other members.",
          "Images you upload can be opened by anyone who has the direct link, so don’t upload pictures of confidential documents.",
          "Your survey answers are shown to other members only as part of the totals.",
          "Administrators can see account, profile, Blueprint, job, survey and report records in order to run the service.",
        ],
      ],
    },
    {
      id: "services",
      title: "Companies that process data for us",
      body: [
        "We use these providers. Each receives only what its job needs:",
        [
          "Google Firebase and Google Cloud: sign-in, database, image storage and hosting.",
          "Google Gemini: when you press the button to improve a draft post, the text of that draft is sent to it. Nothing else is sent.",
          "Resend: sends our emails, so it receives your email address and the message.",
          "Typesense: powers search. It holds published content such as posts, jobs, events, groups and company pages, with the author’s name.",
          "Cloudinary: stores and resizes some images.",
          "DiceBear: draws the initials shown when a member has no photo. It receives the name or initials to draw.",
          "Google Fonts: supplies the typeface, so it receives your IP address.",
        ],
        "Some of these providers may process data outside India. We may also share data when a law, court or authorised government body requires it, or if the business changes hands, in which case we’ll tell you first.",
      ],
    },
    {
      id: "keep",
      title: "How long we keep it",
      body: [
        "We keep your data while your account is open. You can delete the account yourself from your profile page. Your profile, Blueprint, pictures, posts and comments are then deleted at once. Any backup copies clear later, on our hosting provider’s normal schedule.",
        "Indian rules require us to keep your sign-up details, which are your name, email address and joining date, for 180 days after that. Content we remove for breaking the law is also kept for 180 days. Only our administrators can see either.",
        "Messages you sent stay with the person who received them. What you published for a company, and forum topics you started, stay without your name.",
      ],
    },
    {
      id: "rights",
      title: "Your choices and rights",
      body: [
        [
          "See and correct your profile and Blueprint at any time from your profile page.",
          "Turn your profile visibility off.",
          "Take your Blueprint out of job matching.",
          "Block another member.",
          "Download a copy of your data from your profile page.",
          "Ask who your data was shared with.",
          "Delete your account from your profile page, or ask us to do it.",
          "Withdraw your consent. That means deleting the account, because it can’t run without this data.",
          "Name someone to act for you if you die or can’t act yourself.",
        ],
        `Write to ${contact} from the email address on your account. We’ll reply within 30 days. If you’re not satisfied, you can complain to our Grievance Officer and, once its complaint process is open, to the Data Protection Board of India. If you live outside India, you may have further rights under your own law.`,
      ],
    },
    {
      id: "safety",
      title: "Keeping it safe",
      body: [
        "Connections to the site are encrypted, and access rules on our database limit who can read each kind of record. No system is perfectly safe. If a breach affects your data, we’ll tell you and the authorities as the law requires.",
      ],
    },
    {
      id: "age",
      title: "Age",
      body: ["Tankonomics is for working professionals aged 18 or over. If we learn that a younger person has an account, we’ll delete it."],
    },
    {
      id: "changes",
      title: "Changes to this policy",
      body: ["If we change something that matters, we’ll tell you in the app or by email before it takes effect. The date at the top shows the latest version."],
    },
    grievance("grievance"),
  ],
};

export const TERMS: LegalDocument = {
  path: "/terms",
  title: "Terms",
  summary: "The rules for using Tankonomics, in plain English.",
  sections: [
    {
      id: "agreement",
      title: "The agreement",
      body: [
        `These terms are between you and ${operator}, ${address} (“we”, “us”), which runs Tankonomics. By creating an account you accept them, along with our Privacy Policy. If you don’t accept them, don’t use the site.`,
      ],
    },
    {
      id: "account",
      title: "Your account",
      body: [
        [
          "You must be 18 or over and use your real name and work details.",
          "One person, one account. Keep your sign-in details to yourself. You’re responsible for what happens under your account.",
          "We review new accounts before they open, and may decline one.",
          "You can delete your account at any time from your profile page.",
        ],
      ],
    },
    {
      id: "rules",
      title: "What isn’t allowed",
      body: [
        "Don’t post, share or send anything that:",
        [
          "belongs to someone else and that you have no right to share, including confidential drawings, tenders or employer documents;",
          "is obscene, invades someone’s privacy, harasses, or insults people for their gender, race, religion, caste or background;",
          "harms children;",
          "infringes a patent, trade mark, copyright or other right;",
          "is knowingly false or misleading, or hides where it came from;",
          "impersonates another person or company;",
          "threatens India’s unity, security or public order, or encourages a crime;",
          "contains a virus or is meant to disrupt a computer;",
          "is an AI-made or altered image, sound or video that looks real and isn’t clearly labelled as such;",
          "advertises an illegal product, or breaks any other law.",
        ],
        "Also, don’t send bulk or unwanted messages, copy member or company data in bulk, or try to get around our limits or security.",
        "If you break these rules, we may remove the content, limit or close your account, and report it where the law requires.",
      ],
    },
    {
      id: "content",
      title: "Your content",
      body: [
        "What you post stays yours. You let us store, show, resize and share it within Tankonomics so that the service works. That permission ends when you delete the content or your account, except for copies we must keep by law.",
        "You’re responsible for what you post. We don’t check everything in advance, and we don’t endorse what members say.",
        "If you use the button that improves a draft with AI, read the result before you post it. It can be wrong.",
      ],
    },
    {
      id: "companies",
      title: "Company pages",
      body: [
        "Company pages are built from public sources and from companies themselves. A page doesn’t mean that a company is a member or that we recommend it. If you represent a company you can claim its page. You must be authorised to do so, and we may ask for proof. If something is wrong, tell us and we’ll check it.",
      ],
    },
    {
      id: "jobs",
      title: "Jobs",
      body: [
        "Job posts must be for real openings, and nobody may charge an applicant a fee. Employers choose whom they contact and hire. We’re not a party to any job offer and can’t promise a result. If someone asks you for money for a job, report it.",
      ],
    },
    {
      id: "news",
      title: "News, events and links",
      body: [
        "News items link to their publishers, and events link to their organisers. We don’t control those sites. Check dates, venues and prices with the organiser before you book anything.",
      ],
    },
    {
      id: "technical",
      title: "Technical information",
      body: [
        "Posts and discussions here aren’t engineering, safety, legal or investment advice. Don’t rely on them for the design, operation, inspection or entry of a tank or any other equipment. Use the applicable codes and a qualified person.",
      ],
    },
    {
      id: "paid",
      title: "Paid plans",
      body: [
        "If we offer paid plans, we’ll show the price, taxes, length and refund rules before you pay, and those will form part of these terms.",
      ],
    },
    {
      id: "service",
      title: "The service and our liability",
      body: [
        "We work to keep Tankonomics running, but it’s provided as it is, and it may change, be interrupted or contain mistakes.",
        "As far as the law allows, we aren’t liable for indirect losses, lost profit or lost business, or for what other members or companies do. Nothing here limits liability that can’t be limited by law, including for fraud.",
      ],
    },
    {
      id: "ending",
      title: "Closing an account",
      body: [
        "We may suspend or close an account that breaks these terms or puts others at risk. Unless there’s an urgent or legal reason not to, we’ll tell you why, and you can ask the Grievance Officer to look at it again.",
      ],
    },
    {
      id: "law",
      title: "Law and changes",
      body: [
        `Indian law applies, and the courts of ${or(d.courts, "city")} deal with disputes. If you use Tankonomics as a consumer in another country, you keep the rights your own law gives you.`,
        "If we change these terms in a way that matters, we’ll tell you before the change takes effect. We’ll also remind you of the rules from time to time, as Indian law requires.",
      ],
    },
    grievance("grievance"),
  ],
};
