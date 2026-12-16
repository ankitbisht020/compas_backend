/**
 * The content the app shows that isn't a trip: company details, policies and help questions.
 * Loaded into the database when it has none (see seedContent in seed.ts); after that the
 * database is the source and these are only the starting text.
 *
 * Placeholders such as {{depositPercent}} are filled in when served (services/content.ts) from
 * the pricing rules and the company record, so the wording always matches the real rules.
 * Have the policies reviewed by a lawyer before launch.
 */
import type { LegalSection } from './schema.ts';

export type CompanyDetails = {
  brand: string;
  /** Registered company name, e.g. "Something Travel Technologies Pvt. Ltd." */
  legalName: string;
  supportEmail: string;
  /** Indian IT rules require naming a Grievance Officer in the privacy policy. */
  grievanceOfficer: string;
  grievanceEmail: string;
  /** WhatsApp support number with country code and no "+", e.g. "919876543210"; null hides it. */
  whatsapp: string | null;
};

/** TODO before launch: the registered company name. */
export const COMPANY_SEED: CompanyDetails = {
  brand: 'Compass',
  legalName: 'Compass',
  supportEmail: 'ankitbisht9837@gmail.com',
  grievanceOfficer: 'Ankit Bisht',
  grievanceEmail: 'ankitbisht9837@gmail.com',
  whatsapp: '919368469905',
};

/** Date the first versions of the policies took effect. */
export const POLICIES_EFFECTIVE_FROM = '2026-12-11';

type LegalSeed = {
  slug: string;
  title: string;
  summary: string;
  sections: LegalSection[];
  /** Travellers unless set. */
  audience?: 'traveller' | 'organiser';
  /** POLICIES_EFFECTIVE_FROM unless set. */
  effectiveFrom?: string;
};
type FaqSeed = { title: string; items: { q: string; a: string; policy?: string }[] };

const TERMS: LegalSeed = {
  slug: 'terms',
  title: 'Terms of use',
  summary: `The agreement between you and {{brand}} when you use the app and book trips.`,
  sections: [
    {
      heading: `What {{brand}} is`,
      blocks: [
        `{{brand}} is a marketplace where you can find and book group trips run by independent trip organisers. When you book, your trip contract is with the organiser who runs it. {{brand}} handles the booking and your payment, and holds your money until the trip runs.`,
        `By creating an account or booking a trip you agree to these terms, our Privacy policy, our Payment policy and our Cancellation and refund policy.`,
      ],
    },
    {
      heading: 'Your account',
      blocks: [
        [
          'You must be 18 or older to create an account and book.',
          'One account per mobile number. You sign in with a one-time code sent to that number, so keep your phone secure.',
          'Keep your details accurate. Organisers rely on your name, age and emergency contact for your safety.',
        ],
      ],
    },
    {
      heading: 'Booking a trip',
      blocks: [
        [
          `When you start a booking we hold your seats for {{holdMinutes}} minutes. If you don't pay in that time, the seats are released.`,
          'Your booking is confirmed only when your payment succeeds. You will see a booking code such as CMP-24817.',
          'You can book for up to 10 travellers at once. You confirm that the details you enter for them are correct and that they agree to these terms.',
          "Traveller names should match a government ID. Organisers may refuse anyone who doesn't meet the trip's stated requirements, such as minimum age or women-only trips.",
        ],
      ],
    },
    {
      heading: 'Prices, payments and cancellations',
      blocks: [
        'Prices, deposits and balance payments are covered by our Payment policy. What happens if you or the organiser cancel is covered by our Cancellation and refund policy. Both are part of these terms.',
      ],
    },
    {
      heading: 'Organisers and the trip itself',
      blocks: [
        `Organisers on {{brand}} go through verification before they can list trips, but they are independent businesses and run the trips themselves. The organiser is responsible for transport, stays, meals, guides, permits and everything else listed in the trip.`,
        'Mountains and weather are unpredictable. Organisers may change the itinerary, timings or campsites for weather, road conditions or safety. A change like this is not a cancellation.',
      ],
    },
    {
      heading: 'Your responsibilities on the trip',
      blocks: [
        [
          "Check the difficulty level and make sure you're fit enough for the trip.",
          'Carry a valid photo ID and anything the trip asks you to bring.',
          'Follow the trip leader’s instructions, especially on safety.',
          'Respect fellow travellers, local communities and the environment. Alcohol and drugs are not allowed on treks.',
        ],
        'The trip leader may remove anyone whose behaviour puts the group at risk. In that case there is no refund.',
      ],
    },
    {
      heading: 'Risks and insurance',
      blocks: [
        'Trekking and outdoor travel carry risks, including altitude, weather, terrain and remote locations far from medical help. You take part at your own risk. Travel insurance is not included unless the trip says so; we strongly recommend you buy it.',
      ],
    },
    {
      heading: 'Reviews',
      blocks: [
        'Reviews must be honest and about a trip you took. We may remove reviews that are fake, abusive, or include other people’s personal details.',
      ],
    },
    {
      heading: 'Our liability',
      blocks: [
        `{{brand}} is not the operator of the trips and is not responsible for the acts or omissions of organisers, transport providers or stays. To the extent the law allows, {{brand}}'s total liability to you for any booking is limited to the amount you paid for that booking. Nothing in these terms limits your rights under Indian consumer protection law.`,
      ],
    },
    {
      heading: 'Suspending or closing accounts',
      blocks: [
        'We may suspend accounts used for fraud, abuse or breaking these terms. You can delete your account at any time from Settings, once you have no upcoming trips.',
      ],
    },
    {
      heading: 'Changes to these terms',
      blocks: [
        'We may update these terms. If a change is significant we will tell you in the app. Bookings you have already made follow the terms that applied when you booked.',
      ],
    },
    {
      heading: 'Law and disputes',
      blocks: [
        `These terms are governed by the laws of India. Disputes are subject to the courts at the city of {{legalName}}'s registered office. Please contact us first at {{supportEmail}}; most problems can be solved quickly.`,
      ],
    },
  ],
};

const PRIVACY: LegalSeed = {
  slug: 'privacy',
  title: 'Privacy policy',
  summary: 'What we collect, why, who sees it and how to delete it.',
  sections: [
    {
      heading: 'Who we are',
      blocks: [
        `{{legalName}} ("{{brand}}", "we") runs the {{brand}} app. This policy explains how we handle your personal data under India's Digital Personal Data Protection Act, 2023 and other applicable laws.`,
      ],
    },
    {
      heading: 'What we collect',
      blocks: [
        [
          'Account details: mobile number, name, email, gender, date of birth, home city, and an emergency contact’s name and number.',
          'Co-traveller details you add to a booking: name, age, gender and mobile number.',
          'Bookings and payments: trips booked, amounts paid and refunded, and payment references. Card, UPI and bank details are handled by our payment partner; we never see or store your card number or UPI PIN.',
          'Saved trips and private trip requests.',
          'Technical information needed to run the service securely, such as your IP address in our server logs.',
        ],
      ],
    },
    {
      heading: 'Why we use it',
      blocks: [
        [
          'To sign you in with one-time codes and keep your account secure.',
          'To make and manage your bookings, take payments and send refunds.',
          'To give organisers what they need to run your trip safely.',
          'To send booking and trip updates. We only send WhatsApp updates and offers if you turn them on, and you can turn them off any time in Settings.',
          'To prevent fraud and meet our legal, tax and accounting duties.',
        ],
      ],
    },
    {
      heading: 'Who we share it with',
      blocks: [
        [
          'The organiser of your trip: traveller names, ages, genders and phone numbers, and your emergency contact, only for trips you book.',
          'Service providers who work for us: payment processing, SMS and WhatsApp delivery, and cloud hosting. They may use your data only to provide their service to us.',
          'Government authorities, when the law requires it.',
        ],
        'We do not sell your personal data.',
      ],
    },
    {
      heading: 'Co-travellers',
      blocks: [
        'If you add other people to a booking, you confirm that they have agreed to you sharing their details with us and the organiser for that trip.',
      ],
    },
    {
      heading: 'How long we keep it',
      blocks: [
        'We keep your account details while your account is open. When you delete your account, we erase your personal details. Booking and payment records are kept for as long as Indian tax and accounting laws require, without your name or contact details attached.',
      ],
    },
    {
      heading: 'Your rights',
      blocks: [
        [
          'See and correct your details: Profile → Personal details.',
          'Withdraw consent to WhatsApp updates: Settings.',
          'Delete your account and personal data: Settings → Delete account.',
          `Ask what data we hold about you, or nominate someone to act for you: write to {{supportEmail}}.`,
        ],
      ],
    },
    {
      heading: 'Security',
      blocks: [
        'Your sign-in is protected by one-time codes that expire after 5 minutes. On your phone, your session is stored in the device’s secure storage. Data travels to our servers encrypted. No system is perfectly secure, but we work to protect your data and will tell you if a breach affects you, as the law requires.',
      ],
    },
    {
      heading: 'Children',
      blocks: [
        'You must be 18 or older to have an account. Children can travel only when an adult books for them and is responsible for them on the trip.',
      ],
    },
    {
      heading: 'Changes and contact',
      blocks: [
        'We will tell you in the app about significant changes to this policy.',
        'Grievance Officer: {{grievanceOfficer}}, {{grievanceEmail}}. We will acknowledge complaints within 24 hours and resolve them within the time the law allows.',
      ],
    },
  ],
};

const CANCELLATION: LegalSeed = {
  slug: 'cancellation',
  title: 'Cancellation and refund policy',
  summary: 'How much you get back if you or the organiser cancel, and when.',
  sections: [
    {
      heading: 'If you cancel',
      blocks: [
        'You can cancel any confirmed booking from My trips before the trip starts. Your refund depends on how close to departure you cancel, and is a percentage of the amount you have paid so far:',
        [
        `{{refund1Days}} or more days before departure: {{refund1Percent}} of what you've paid.`,
        `{{refund2Days}} to {{refund2DaysTo}} days before: {{refund2Percent}}.`,
        `{{refund3Days}} to {{refund3DaysTo}} days before: {{refund3Percent}}.`,
        `{{noRefundDays}} days before departure or later, or if you don't show up: no refund.`,
      ],
        `Example: you book 2 seats on a {{examplePrice}} trip and pay the {{exampleDeposit}} deposit. If you cancel 20 days before departure, you get {{refund2Percent}} of {{exampleDeposit}}, which is {{exampleRefund}}.`,
        'The booking screen always shows exactly how much you would get back if you cancel today.',
      ],
    },
    {
      heading: 'Trips with their own rules',
      blocks: [
        'A few organisers, with our agreement, set different refund rules for a trip, or make it non-refundable. When a trip has its own rules, the trip page and checkout show them before you pay, and they apply instead of the steps above.',
        'Your booking always follows the rules shown when you booked, even if the trip’s rules change later.',
      ],
    },
    {
      heading: 'Cancelling part of a booking',
      blocks: [
        'Cancelling in the app cancels the whole booking. If only some travellers in your booking can’t come, contact us before cancelling.',
      ],
    },
    {
      heading: 'Unpaid balance',
      blocks: [
        `If you paid a deposit, the balance is due {{balanceDays}} days before departure. If it isn't paid by then, the organiser may release your seats. The booking is then treated as cancelled by you on the due date, and the {{refund3Percent}} refund applies to what you paid.`,
      ],
    },
    {
      heading: 'If the organiser cancels',
      blocks: [
        'If the organiser cancels a departure, for any reason, you get 100% of what you paid back. Where the organiser offers another date, you can choose to move to it instead.',
      ],
    },
    {
      heading: 'Changes during the trip',
      blocks: [
        'Changes to the itinerary for weather, road conditions or safety are not cancellations and are not refunded. If a major part of the trip can’t go ahead for reasons within the organiser’s control, contact us and we will work out a fair partial refund with the organiser.',
        'There is no refund for no-shows, for leaving a trip early by choice, or if the trip leader removes you for unsafe behaviour.',
      ],
    },
    {
      heading: 'If your payment goes through but the seats are gone',
      blocks: [
        `Seats are held for {{holdMinutes}} minutes while you pay. In the rare case that the hold runs out and the seats sell before your payment completes, we refund the full amount automatically.`,
      ],
    },
    {
      heading: 'How refunds are paid',
      blocks: [
        'We start your refund as soon as the booking is cancelled. It goes back to the UPI account, card or bank account you paid with and usually arrives in 5–7 working days, depending on your bank.',
        `If a refund hasn't arrived after 7 working days, write to {{supportEmail}} with your booking code.`,
      ],
    },
  ],
};

const PAYMENTS: LegalSeed = {
  slug: 'payments',
  title: 'Payment policy',
  summary: 'Prices, deposits, balance payments and how your money is protected.',
  sections: [
    {
      heading: 'Prices',
      blocks: [
        `Prices are per person in Indian rupees and include {{gstPercent}} GST. Checkout shows the GST included in your total. The price you see at checkout is the price you pay; later price changes don't affect your booking.`,
        `There are no booking fees on top of the trip price.`,
      ],
    },
    {
      heading: 'Paying a deposit or in full',
      blocks: [
        [
          `Pay {{depositPercent}} now (rounded to the nearest ₹100 per seat) to confirm your seats, and the rest at least {{balanceDays}} days before departure.`,
          'Or pay the full amount at once.',
          `If the trip leaves in fewer than {{balanceDays}} days, the full amount is due when you book.`,
        ],
        'You can pay your balance any time from My trips.',
      ],
    },
    {
      heading: 'How to pay',
      blocks: [
        'Pay with UPI, debit or credit card, or netbanking. Payments are processed by our payment partner, Razorpay, and are protected by your bank’s security checks. We never see or store your card number or UPI PIN.',
      ],
    },
    {
      heading: 'Your money is protected',
      blocks: [
        `You pay {{brand}}, not the organiser. We hold your payment and pay the organiser 25% five days before departure and the remaining 75% two days after the trip ends. If the organiser cancels, you get everything back.`,
      ],
    },
    {
      heading: 'Failed payments',
      blocks: [
        'If money leaves your account but your booking isn’t confirmed, the payment is reversed automatically, usually within 5–7 working days. You haven’t been charged for a booking unless the app shows it as confirmed.',
      ],
    },
    {
      heading: 'Records',
      blocks: [
        'Every payment and refund on your account is listed under Profile → Payments and refunds.',
      ],
    },
  ],
};


/** What organisers agree to when they join (partner portal sign-up). */
const ORGANISER_TERMS: LegalSeed = {
  slug: 'organiser-terms',
  audience: 'organiser',
  effectiveFrom: '2026-12-14',
  title: 'Organiser agreement',
  summary: `The agreement between you and {{brand}} when you list and run trips on {{brand}}.`,
  sections: [
    {
      heading: 'What this agreement covers',
      blocks: [
        `{{brand}} is a marketplace where travellers find and book group trips run by independent organisers like you. You run the trip; {{brand}} lists it, takes bookings and payments, and pays you. By creating an organiser account you agree to this agreement and our Privacy policy, for yourself and for the business you name when you join.`,
      ],
    },
    {
      heading: 'Your account and verification',
      blocks: [
        [
          'You must be 18 or older and allowed to run trips in India. The business details you give must be true and kept up to date.',
          `Before we pay you, we verify your PAN, the owner's ID proof and your bank account. We may ask for more documents, such as a GST certificate or proof of past trips.`,
          `Your first 3 trips are checked by the {{brand}} team before they go live. After that, trips you submit go live straight away, and we may still review or remove them.`,
          'You are responsible for everything done from your account. Tell us at once if you think someone else has used it.',
        ],
      ],
    },
    {
      heading: 'Listing trips',
      blocks: [
        [
          'Describe each trip honestly: the itinerary, what is and isn’t included, stays, transport, difficulty and age limits. Travellers book on the strength of your listing.',
          'Use only photos you took or have the right to use, and that show the actual trip.',
          `Prices are per person and include {{gstPercent}} GST. Each departure can have its own price. The price a traveller pays is the price shown when they booked; later changes don't affect existing bookings.`,
          `Travellers pay {{depositPercent}} to book and the rest {{balanceDays}} days before departure. These rules are the same on every trip.`,
        ],
      ],
    },
    {
      heading: 'Fees',
      blocks: [
        'For each confirmed booking we keep:',
        [
          `{{brand}} commission of {{commissionPercent}} of the price, plus {{gstOnFeesPercent}} GST on the commission.`,
          `The payment gateway fee of {{gatewayPercent}} of the price, plus {{gstOnFeesPercent}} GST on it.`,
          `GST TCS of {{tcsPercent}} and income-tax TDS of {{tdsPercent}}, both on the price before GST. We deposit these with the government in your name, so you can claim them back in your returns.`,
        ],
        `Launch offer: no commission on departures that start within {{launchOfferMonths}} months of the day you join. The gateway fee, TCS and TDS still apply.`,
        'Every payout shows this breakdown. We will give you at least 30 days’ notice before changing our fees, and changes never apply to bookings already made.',
      ],
    },
    {
      heading: 'Payouts',
      blocks: [
        `For each departure we pay you {{payoutBeforePercent}} of what you are owed {{payoutBeforeDays}} days before it leaves, and the remaining {{payoutAfterPercent}} {{payoutAfterDays}} days after it ends.`,
        'Payouts go only to your verified bank account. We may hold a payout while a traveller complaint about that departure is open, while your verification is incomplete, or if we suspect fraud, and we will tell you why.',
        'Refunds to travellers that are your responsibility (see below) are taken from your payouts. If your payouts are not enough to cover them, you agree to pay us the difference.',
      ],
    },
    {
      heading: 'When travellers cancel',
      blocks: [
        `Travellers can cancel from the app. Unless we have agreed otherwise, your trips use the standard {{brand}} refund rules: {{refund1Percent}} back {{refund1Days}} or more days before departure, {{refund2Percent}} from {{refund2Days}} days, {{refund3Percent}} from {{refund3Days}} days, and nothing after that. Refunds are a share of what the traveller has paid.`,
        `Some organisers may set their own rules for a trip, or make it non-refundable, once {{brand}} has turned this on for their account. A booking always follows the rules shown when it was made.`,
        `{{brand}} works out and pays each refund automatically. You keep your share of whatever the traveller doesn't get back.`,
      ],
    },
    {
      heading: 'When you cancel or change a trip',
      blocks: [
        'If you cancel a departure that has bookings, for any reason, every traveller gets 100% of what they paid back, and this comes from your payouts. Offer another date where you can.',
        'Avoid cancelling. Cancelling departures often, or late, may lead to your trips being hidden or your account being suspended.',
        'You may change an itinerary during a trip for weather, road conditions or safety. Major changes that are within your control are treated as a partial cancellation, and we will work out a fair refund with you.',
      ],
    },
    {
      heading: 'Running the trip',
      blocks: [
        [
          'You are responsible for running each trip as listed, including transport, stays, meals, permits and trip leaders.',
          'Use licensed vehicles and drivers, and stays that are safe and legally run. Get every permit the trip needs.',
          'Each departure needs a trip leader who knows the route, can give basic first aid and can be reached by phone. Add the leader in the portal before the trip.',
          'Tell us within 24 hours about any accident, injury, serious complaint or police matter on a trip.',
        ],
      ],
    },
    {
      heading: 'Travellers’ personal data',
      blocks: [
        'The traveller list gives you names, ages, phone numbers and emergency contacts so you can run the trip safely. Use them only for that trip.',
        [
          'Don’t use them for marketing or share them with anyone who isn’t helping run the trip.',
          'Keep them secure and delete any copies, such as downloaded lists, within 30 days after the trip ends.',
          `Don’t ask travellers you met through {{brand}} to book or pay outside {{brand}}.`,
        ],
      ],
    },
    {
      heading: 'Reviews',
      blocks: [
        'Travellers can review a trip after it ends. Don’t offer anything in return for reviews, write reviews of your own trips, or pressure travellers about what they write. You can reply to reviews, and report ones that break our rules.',
      ],
    },
    {
      heading: 'Suspension and closing your account',
      blocks: [
        `We may hide your trips or suspend your account if you break this agreement, if travellers' safety is at risk, or if the law requires it. Where we can, we will tell you first and give you a chance to fix the problem.`,
        'You can close your account at any time. Departures that already have bookings must still run, or be cancelled under this agreement, and payouts and refunds for them are settled as usual.',
      ],
    },
    {
      heading: 'Responsibility',
      blocks: [
        `You run the trips and are responsible to travellers for them. You agree to cover {{brand}}'s losses from claims that arise from how a trip was run or from you breaking this agreement. {{brand}} is responsible for the booking and payment service, and its total liability to you is limited to the fees it earned from your bookings in the 12 months before the claim.`,
      ],
    },
    {
      heading: 'Changes and contact',
      blocks: [
        'We may update this agreement. We will tell you at least 30 days before changes take effect; if you keep listing trips after that, the new version applies. Indian law governs this agreement.',
        `Questions: write to {{supportEmail}}.`,
      ],
    },
  ],
};

export const LEGAL_SEED: LegalSeed[] = [TERMS, PRIVACY, CANCELLATION, PAYMENTS, ORGANISER_TERMS];

export const FAQ_SEED: FaqSeed[] = [
  {
    title: 'Booking',
    items: [
      {
        q: 'How does booking work?',
        a: `Pick a trip and a departure date, tap Book now, and add the travellers. We hold your seats for {{holdMinutes}} minutes while you pay. Your booking is confirmed as soon as the payment succeeds, and it appears in My trips.`,
      },
      {
        q: `Is my seat confirmed if I only pay {{depositPercent}}?`,
        a: `Yes. Paying {{depositPercent}} confirms your seats. Pay the rest at least {{balanceDays}} days before departure from My trips, or your seats may be released.`,
        policy: 'payments',
      },
      {
        q: 'Can I book for my friends?',
        a: 'Yes, up to 10 travellers in one booking. Add each person’s name as on their ID, age, gender and mobile number at checkout.',
      },
      {
        q: 'Who runs the trips?',
        a: `Independent trip organisers. Every organiser is verified before they can list trips on {{brand}}, and the trip page shows how many trips they've run and their reviews.`,
      },
      {
        q: 'Are there trips just for women?',
        a: 'Yes. Choose the Women category on Explore to see women-only trips.',
      },
    ],
  },
  {
    title: 'Payments',
    items: [
      {
        q: 'How can I pay?',
        a: 'UPI, debit and credit cards, and netbanking, processed securely by Razorpay.',
        policy: 'payments',
      },
      {
        q: 'Is GST included in the price?',
        a: `Yes. All prices include {{gstPercent}} GST, and checkout shows how much of your total is GST. There are no extra booking fees.`,
      },
      {
        q: 'Money was debited but my booking isn’t confirmed. What now?',
        a: 'The payment will be reversed automatically, usually within 5–7 working days. If it isn’t, contact us with the date and amount.',
      },
      {
        q: 'Who gets my money?',
        a: `You pay {{brand}}, and we hold it. The organiser gets 25% five days before departure and the rest two days after the trip, so you're protected if anything goes wrong.`,
      },
    ],
  },
  {
    title: 'Cancellations and refunds',
    items: [
      {
        q: 'How much do I get back if I cancel?',
        a: `On most trips, {{refund1Percent}} of what you've paid if you cancel {{refund1Days}}+ days before departure, {{refund2Percent}} from {{refund2Days}} days, {{refund3Percent}} from {{refund3Days}} days, and nothing after that. A few trips have their own rules, shown on the trip page before you pay. Your booking screen shows the exact amount for today.`,
        policy: 'cancellation',
      },
      {
        q: 'What if the organiser cancels?',
        a: 'You get 100% of what you paid back.',
        policy: 'cancellation',
      },
      {
        q: 'How long do refunds take?',
        a: 'We start the refund straight away. It usually reaches your UPI, card or bank account in 5–7 working days.',
      },
      {
        q: 'How do I cancel?',
        a: 'Open the booking in My trips and tap Cancel booking. You’ll see the refund amount before you confirm.',
      },
    ],
  },
  {
    title: 'On the trip',
    items: [
      {
        q: 'When do I get the trip leader’s details?',
        a: 'Your trip leader’s name and number are shared 48 hours before departure, on your booking screen.',
      },
      {
        q: 'Where do I get picked up?',
        a: 'The pickup point and time are on the trip page and your booking screen. Tap “Open pickup point in Maps” for directions.',
      },
      {
        q: 'What if the weather changes the plan?',
        a: 'Organisers may change the route or campsites for weather or safety. This isn’t a cancellation, but if a major part of the trip can’t happen, contact us.',
        policy: 'cancellation',
      },
    ],
  },
  {
    title: 'Your account',
    items: [
      {
        q: 'How do I change my details?',
        a: 'Go to Profile → Personal details. Your mobile number can’t be changed because you sign in with it.',
      },
      {
        q: 'Why do you need an emergency contact?',
        a: 'Trips go to remote places. If something happens, your trip leader needs someone to call.',
      },
      {
        q: 'How do I delete my account?',
        a: 'Go to Profile → Settings → Delete account. You’ll need to cancel or finish any upcoming trips first.',
        policy: 'privacy',
      },
    ],
  },
];
