/** Portal translations (English + Marathi). Admin screens are English-only by design. Missing Marathi keys fall back to English. */
export type Lang = "en" | "mr";
export const isLang = (v: string): v is Lang => v === "en" || v === "mr";

const en = {
  "nav.home": "Home", "nav.inventory": "Inventory", "nav.leads": "Leads", "nav.customers": "Customers", "nav.commission": "Commission", "nav.team": "Team", "nav.profile": "Profile",
  "nav.bookings": "My property", "nav.payments": "Payments", "nav.signout": "Sign out",
  "home.hello": "Hello", "home.howYouDo": "Here's how you're doing.", "home.mySales": "My sales", "home.myCustomers": "My customers", "home.payable": "Commission payable", "home.paid": "Commission paid",
  "home.awaiting": "awaiting approval", "home.bookings": "bookings", "home.quick": "Quick actions", "home.addLead": "+ Add lead", "home.addCustomer": "+ Add customer",
  "commission.title": "My commission", "commission.ledger": "Ledger", "commission.payouts": "Payouts received", "commission.statement": "Statement", "commission.how": "How this was calculated", "commission.teamSale": "Team member's sale",
  "team.title": "My team", "team.intro": "Associates you brought in. You see their totals only — never their customers.", "team.level": "Level", "team.bookings": "Bookings", "team.sales": "Sales value", "team.myOverride": "Your override earned", "team.empty": "No one has joined under you yet.", "team.off": "Multi-level commission is not enabled by the company.",
  "profile.title": "Profile", "profile.language": "Language", "profile.password": "Change password",
  "c.hello": "Welcome", "c.yourProperty": "Your property", "c.paid": "Paid", "c.pending": "Pending", "c.total": "Total price", "c.nextDue": "Upcoming payments", "c.schedule": "Payment schedule", "c.receipts": "Receipts", "c.download": "Download receipt", "c.due": "Due", "c.status": "Status", "c.noBookings": "You have no bookings yet.", "c.date": "Date", "c.amount": "Amount", "c.mode": "Mode", "c.overdue": "Overdue",
} as const;
export type Key = keyof typeof en;

const mr: Partial<Record<Key, string>> = {
  "nav.home": "मुख्यपृष्ठ", "nav.inventory": "युनिट्स", "nav.leads": "लीड्स", "nav.customers": "ग्राहक", "nav.commission": "कमिशन", "nav.team": "टीम", "nav.profile": "प्रोफाइल",
  "nav.bookings": "माझी मालमत्ता", "nav.payments": "देयके", "nav.signout": "बाहेर पडा",
  "home.hello": "नमस्कार", "home.howYouDo": "तुमची कामगिरी पुढीलप्रमाणे आहे.", "home.mySales": "माझी विक्री", "home.myCustomers": "माझे ग्राहक", "home.payable": "देय कमिशन", "home.paid": "मिळालेले कमिशन",
  "home.awaiting": "मंजुरीच्या प्रतीक्षेत", "home.bookings": "बुकिंग्ज", "home.quick": "जलद कृती", "home.addLead": "+ लीड जोडा", "home.addCustomer": "+ ग्राहक जोडा",
  "commission.title": "माझे कमिशन", "commission.ledger": "खातेवही", "commission.payouts": "मिळालेली देयके", "commission.statement": "विवरण", "commission.how": "हे कसे मोजले", "commission.teamSale": "टीम सदस्याची विक्री",
  "team.title": "माझी टीम", "team.intro": "तुम्ही आणलेले सहयोगी. तुम्हाला फक्त त्यांचे एकूण आकडे दिसतात — त्यांचे ग्राहक कधीही नाही.", "team.level": "स्तर", "team.bookings": "बुकिंग्ज", "team.sales": "विक्री मूल्य", "team.myOverride": "तुमचे ओव्हरराइड कमिशन", "team.empty": "तुमच्या अंतर्गत अजून कोणीही नाही.", "team.off": "कंपनीने बहु-स्तरीय कमिशन सुरू केलेले नाही.",
  "profile.title": "प्रोफाइल", "profile.language": "भाषा", "profile.password": "पासवर्ड बदला",
  "c.hello": "स्वागत आहे", "c.yourProperty": "तुमची मालमत्ता", "c.paid": "भरलेले", "c.pending": "बाकी", "c.total": "एकूण किंमत", "c.nextDue": "येणारी देयके", "c.schedule": "पैसे भरण्याचे वेळापत्रक", "c.receipts": "पावत्या", "c.download": "पावती डाउनलोड करा", "c.due": "देय तारीख", "c.status": "स्थिती", "c.noBookings": "तुमचे अजून कोणतेही बुकिंग नाही.", "c.date": "तारीख", "c.amount": "रक्कम", "c.mode": "पद्धत", "c.overdue": "थकीत",
};

export const tr = (lang: string, key: Key): string => (lang === "mr" ? mr[key] : undefined) ?? en[key];
export const translator = (lang: string) => (key: Key) => tr(lang, key);
