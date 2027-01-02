import type { AppLanguage } from "./storage";

const messages: Record<AppLanguage, Record<string, string>> = {
  en: {
    tagline: "Maths that stays on your phone", help: "Help", language: "Language",
    solve: "Solve", formulas: "Formulas", history: "History", helpTab: "Help",
    online: "Online", offline: "Offline", chooseLanguage: "Choose language",
    calculate: "Calculate", simplify: "Simplify", expand: "Expand", factor: "Factor",
    derivative: "Derivative", integral: "Integral", matrix: "Matrix", word: "Word Problem",
    problem: "Problem", describeProblem: "Describe the word problem", variable: "Variable",
    radians: "Radians", degrees: "Degrees", lower: "Lower", upper: "Upper",
    secondMatrix: "Second matrix", solveButton: "Solve", keypad: "Keypad", hideKeys: "Hide keys",
    answer: "Answer", explanation: "Step-by-step explanation", explainSteps: "Explain these steps",
    refreshExplanation: "Refresh explanation", ready: "Ready when you are",
  },
  ta: {
    tagline: "உங்கள் மொபைலிலேயே கணிதம்", help: "உதவி", language: "மொழி",
    solve: "தீர்வு", formulas: "சூத்திரங்கள்", history: "வரலாறு", helpTab: "உதவி",
    online: "இணையம் உள்ளது", offline: "இணையம் இல்லை", chooseLanguage: "மொழியைத் தேர்ந்தெடுக்கவும்",
    calculate: "கணக்கிடு", simplify: "சுருக்கு", expand: "விரிவாக்கு", factor: "காரணிப்படுத்து",
    derivative: "வகையீடு", integral: "தொகையீடு", matrix: "அணி", word: "வார்த்தைக் கணக்கு",
    problem: "கணக்கு", describeProblem: "வார்த்தைக் கணக்கை விவரிக்கவும்", variable: "மாறி",
    radians: "ரேடியன்", degrees: "டிகிரி", lower: "கீழ் வரம்பு", upper: "மேல் வரம்பு",
    secondMatrix: "இரண்டாவது அணி", solveButton: "தீர்வு காண்", keypad: "விசைப்பலகை", hideKeys: "விசைகளை மறை",
    answer: "விடை", explanation: "படிப்படியான விளக்கம்", explainSteps: "படிகளை விளக்கு",
    refreshExplanation: "விளக்கத்தைப் புதுப்பி", ready: "தயார்!",
  },
  hi: {
    tagline: "आपके फ़ोन पर ही गणित", help: "मदद", language: "भाषा",
    solve: "हल करें", formulas: "सूत्र", history: "इतिहास", helpTab: "मदद",
    online: "ऑनलाइन", offline: "ऑफ़लाइन", chooseLanguage: "भाषा चुनें",
    calculate: "गणना", simplify: "सरलीकरण", expand: "विस्तार", factor: "गुणनखंड",
    derivative: "अवकलज", integral: "समाकलन", matrix: "मैट्रिक्स", word: "शब्द समस्या",
    problem: "प्रश्न", describeProblem: "शब्द समस्या लिखें", variable: "चर",
    radians: "रेडियन", degrees: "डिग्री", lower: "निचली सीमा", upper: "ऊपरी सीमा",
    secondMatrix: "दूसरा मैट्रिक्स", solveButton: "हल करें", keypad: "कीपैड", hideKeys: "कीपैड छिपाएँ",
    answer: "उत्तर", explanation: "चरण-दर-चरण व्याख्या", explainSteps: "चरण समझाएँ",
    refreshExplanation: "व्याख्या फिर से दिखाएँ", ready: "जब आप तैयार हों!",
  },
};

export function translate(language: AppLanguage, key: string): string {
  return messages[language][key] ?? messages.en[key] ?? key;
}
