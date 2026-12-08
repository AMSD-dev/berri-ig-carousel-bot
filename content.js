// Berri content system.
//
// Every day of the week has its own FORMAT. Each format is built to earn a
// specific reaction on Instagram:
//   - saves    (people keep it to use later: meals, swaps, logging skills)
//   - shares   (people send it to a friend: myths, challenges, mindset)
//   - comments (people answer it: this-or-that guesses)
// Every post is something a person can DO today, not just read about.
//
// Berri tracks vitamins, minerals and gut health, not calories. So posts lead
// with nutrients (fibre, iron, vitamin C...). Protein can appear as one number
// among others. Calorie counts never appear.

// ---------------------------------------------------------------------------
// Brand. Colours sampled from the berriapp.ca home page.
// ---------------------------------------------------------------------------
export const BRAND = {
  name: "Berri", // wordmark text on every slide
  url: "berriapp.ca",
  colors: {
    background: "#F8F0EC", // warm blush page background
    surface: "#FFFCFA", // cards on top of the background
    accent: "#CA8161", // terracotta: start of the brand gradient
    accentLight: "#DEBD9D", // sand: end of the brand gradient
    accentStrong: "#B86E50", // slightly deeper terracotta, for highlighted headline words and buttons
    accentText: "#A65F42", // deeper still, for small accent text so it stays readable
    accentSoft: "#EEDDD0", // peach glow (photo placeholders, call-to-action slide)
    border: "#EBD3C6", // thin outline on pills
    text: "#3C302A", // headlines (brand dark brown)
    textMuted: "#6F5C53", // body text: the brand's #8F7A70, darkened for phone readability
    textSubtle: "#8F7A70", // brand grey for small details (slide counter, URL)
    onAccent: "#FFFFFF", // text on the accent colour
  },
  // Font files live in assets/.
  fonts: {
    heading: { file: "cormorant-garamond-latin-500-normal.woff2", family: "Cormorant Garamond" },
    body: { file: "inter-latin-400-normal.woff2", family: "Inter" },
    bodyBold: { file: "inter-latin-600-normal.woff2", family: "Inter" },
  },
};

// Day of week (0 = Sunday) -> format key
export const WEEKLY_SCHEDULE = {
  1: "meal_blueprint", // Monday: a meal to save for the week
  2: "myth", // Tuesday: myth vs fact (shareable)
  3: "this_or_that", // Wednesday: guess in the comments
  4: "smart_swaps", // Thursday: swaps for one situation (saves + shares)
  5: "challenge", // Friday: 7-day habit with a friend (shares, tags)
  6: "logging_101", // Saturday: practical logging skills (saves)
  0: "mindset", // Sunday: consistency over perfection (shares)
};

const CTA_RULES = `Slide 5 is the call to action. Its headline is a 2-5 word action (e.g. "Save this for Sunday prep", "Send this to your lunch buddy", "Drop your guess below"). Its body (max 22 words) tells them what to do next and invites them to see what their meals are missing with Berri. Do not say "link in bio" on the slide.`;

// photos: "all"   = every slide gets a food photo
//         "cover" = only the cover has a photo; inner slides are plain brand
//                   colour, which reads better for text-heavy lists
export const FORMATS = {
  meal_blueprint: {
    tag: "MEAL BLUEPRINT",
    goal: "saves",
    photos: "all",
    guide: `One simple meal or meal-prep idea someone could make this week, built around the nutrients it delivers.
Slide 1: the hook. Name the meal and its payoff in a friendly way (e.g. "The lentil bowl that covers your iron"). Body: one line on who it's for or when to make it.
Slide 2: INGREDIENTS. One ingredient per line with a rough portion for ONE serving (e.g. "1 cup cooked lentils").
Slide 3: HOW TO MAKE IT. 3-4 short steps, one per line. Keep it under 20 minutes or batch-friendly.
Slide 4: WHAT'S IN IT. Per serving, approximately: protein and fibre in grams, then 2-3 standout vitamins or minerals named as "good source of" or "about X% of your daily value". Start the body with "Per serving, roughly:". Never give calories.
${CTA_RULES}`,
    topics: [
      "Iron-Rich Lentil and Spinach Bowl (with a Vitamin C Squeeze)",
      "Overnight Oats with Chia and Berries",
      "Sheet-Pan Salmon, Sweet Potato and Broccoli",
      "Yogurt Parfait with Kiwi and Pumpkin Seeds",
      "Black Bean Burrito Bowl Meal Prep",
      "Egg and Veggie Muffin Cups",
      "Tofu and Bok Choy Stir-Fry",
      "Kefir Berry Breakfast Smoothie",
      "Five-Minute Canned Salmon Toast",
      "Big-Batch Minestrone Soup",
      "Homemade Magnesium Trail Mix",
    ],
  },

  myth: {
    tag: "MYTH vs FACT",
    goal: "shares",
    photos: "cover",
    guide: `Bust one common nutrition myth with a clear, plain-language correction. Confident, never preachy, and never overstate the science. Do not cite studies.
Slide 1: the hook. State the myth as a question that makes people stop (e.g. "Is frozen broccoli really less healthy?"). Body: "Most people believe this. Swipe."
Slide 2: THE MYTH: what people think and why it sounds right.
Slide 3: THE FACT: what is actually true, in plain words.
Slide 4: WHAT TO DO INSTEAD: 2-3 concrete actions, one per line.
${CTA_RULES}`,
    topics: [
      "Frozen Vegetables Are Less Nutritious Than Fresh",
      "Spinach Is the Best Source of Iron",
      "Only Dairy Gives You Calcium",
      "A Multivitamin Covers Everything You Need",
      "Carbs Are the Enemy",
      "Juice Cleanses Detox Your Body",
      "Eating Well Means Eating Less",
      "You Have to Count Calories to Eat Well",
      "Plant Protein Doesn't Count",
      "Gut Health Needs Expensive Supplements",
      "Brown Eggs Are Healthier Than White Eggs",
    ],
  },

  this_or_that: {
    tag: "THIS OR THAT",
    goal: "comments",
    photos: "cover",
    guide: `Two everyday foods side by side. People guess which has more of one nutrient, comment their guess, then swipe for the reveal.
Use common, widely published values (like national food composition tables) and a realistic serving for each food, e.g. "1 medium orange", "1 cup cooked". Every number starts with "about". If the gap is small, say it's close.
Slide 1: the hook, the question (e.g. "Orange or red pepper: which has more vitamin C?"). Body: "Guess in the comments before you swipe."
Slide 2: MEET THE CONTENDERS. First line exactly "Lock in your guess:", then one line per food with its serving size.
Slide 3: THE ANSWER. Name the winner, then one line per food with its approximate amount.
Slide 4: WHY IT MATTERS. What this nutrient does in plain words, plus 2 easy ways to get more of it, one per line.
${CTA_RULES} For this format the headline should invite them to comment whether they guessed right.`,
    topics: [
      "Orange vs Red Bell Pepper: Vitamin C",
      "Lentils vs Chicken Breast: Iron",
      "Banana vs Baked Potato with Skin: Potassium",
      "Almonds vs Pumpkin Seeds: Magnesium",
      "Blueberries vs Raspberries: Fibre",
      "Oatmeal vs Corn Flakes: Fibre",
      "Salmon vs Chicken: Vitamin D",
      "Broccoli vs Carrots: Vitamin C",
      "Sweet Potato vs White Potato: Vitamin A",
      "Beef vs Chickpeas: Zinc",
    ],
  },

  smart_swaps: {
    tag: "SMART SWAPS",
    goal: "saves + shares",
    photos: "cover",
    guide: `3-4 easy swaps for one everyday situation. Each swap ADDS something (fibre, protein, vitamins, minerals, gut-friendly foods). Never frame the original food as bad.
Slide 1: the hook, naming the situation (e.g. "Your coffee order, upgraded"). Body: one line, e.g. "Small swaps, more nutrients. Same vibe."
Slides 2-4: one or two swaps per slide. Headline: "Swap X for Y". Body: what the swap adds, in one or two short lines, with approximate amounts where useful.
${CTA_RULES}`,
    topics: [
      "Your Coffee Shop Order",
      "The Afternoon Snack Drawer",
      "The Fast-Food Drive-Thru",
      "Takeout Night",
      "Grab-and-Go Breakfast",
      "Movie Night Snacks",
      "Pasta Night",
      "Lunch at Work",
      "The Smoothie Bar",
      "Gas Station Road Trip Snacks",
    ],
  },

  challenge: {
    tag: "7-DAY CHALLENGE",
    goal: "shares + tags",
    photos: "all",
    guide: `A 7-day habit people start this week with a friend. Small, specific and doable. It adds a habit; it never restricts.
Slide 1: the hook, naming the challenge (e.g. "The 7-day fibre-at-every-meal challenge"). Body: one line on who should try it.
Slide 2: THE RULES: how it works, one rule per line.
Slide 3: THE PLAN: day-by-day ideas, one short line per day ("Day 1: ..."), 7 lines max.
Slide 4: HOW TO KEEP GOING: 2-3 lines (a rough guess counts, missed a meal? pick it up at the next one, log it in Berri to see your week add up).
${CTA_RULES} For this format the headline should tell them to tag or send it to a friend to do it together.`,
    topics: [
      "Protein at Breakfast",
      "30 Different Plants in a Week",
      "A Fibre Food at Every Meal",
      "Veggies at Every Meal",
      "Log Every Meal for a Week",
      "Eat the Rainbow (Five Colours a Day)",
      "One Fermented Food a Day",
      "The Water Bottle Refill Challenge",
      "One New Vegetable a Day",
      "Pair Iron with Vitamin C",
    ],
  },

  logging_101: {
    tag: "LOGGING 101",
    goal: "saves",
    photos: "cover",
    guide: `One practical food-logging skill, explained so a beginner can use it today.
Slide 1: the hook (e.g. "Read a nutrition label in 60 seconds"). Body: one line on why it helps.
Slide 2: THE SKILL, step 1-2, one per line.
Slide 3: THE SKILL, step 3-4 plus one common mistake to avoid.
Slide 4: HOW BERRI MAKES IT EASIER. Explain in plain words how Berri helps with this exact skill: you describe the meal in everyday words (no barcode, no weighing), a rough guess is fine, and Berri shows which vitamins and minerals you've covered plus the one change that helps most. Headline something like "Or just tell Berri".
${CTA_RULES}`,
    topics: [
      "Read a Nutrition Label in 60 Seconds",
      "Estimate Portions with Your Hand",
      "Log a Restaurant Meal",
      "Log Weekends and Parties Without Stress",
      "Log Homemade Soups and Stir-Fries",
      "What % Daily Value Actually Means",
      "Catch Up After a Day You Forgot to Log",
      "Log Coffee and Drinks",
      "Log the Snacks You Graze On",
      "What 'Fortified' Means on a Label",
    ],
  },

  mindset: {
    tag: "MINDSET",
    goal: "shares",
    photos: "all",
    guide: `A relatable, warm post about consistency and a calm relationship with food that people send to a friend. It must end in one practical rule they can use tomorrow.
Slide 1: the hook, a relatable truth (e.g. "One off day doesn't undo a good week"). Body: one line.
Slide 2: THE PROBLEM: what's actually happening, in their words, not a lecture.
Slide 3: THE SHIFT: the reframe.
Slide 4: THE RULE: one practical rule, plus how to apply it tomorrow.
${CTA_RULES}`,
    topics: [
      "Consistency Over Perfection",
      "The 80/20 Approach",
      "No Guilt After an Off Day",
      "Add, Don't Subtract",
      "One Change at a Time",
      "A Rough Log Beats No Log",
      "Food Isn't a Moral Choice",
      "Restart at the Next Meal, Not Monday",
      "Eating Well in a Busy Week",
      "Your Plate vs Influencer Plates",
    ],
  },
};

// Rules every post must follow. Kept separate so they are easy to read and edit.
export const GUARDRAILS = `CONTENT GUARDRAILS (these override everything else):
- Nutrition numbers must be approximate and realistic for common foods. Always give the serving size and use words like "about" or "roughly". Never invent studies, statistics, surveys or testimonials, and never write "studies show".
- No calorie counts and no personal calorie targets. No very-low-calorie plans, no fasting, no detox or cleanse claims, no "good" vs "bad" foods, no "clean eating", no "cheat meals", and no guilt or shame language.
- No promises about weight loss or results, no before-and-after framing, and no body-image language (no "flat belly", "toned", "bikini body", "guilt-free").
- No medical advice. Do not say a food treats, cures or prevents any condition. For allergies, medical conditions, medications or pregnancy, the most a post says is "check with a doctor or dietitian".
- Do not recommend supplement doses.
- Tone: encouraging and practical, like a friend who knows nutrition, not a diet coach.`;

export function buildPrompt(formatKey, topic) {
  const f = FORMATS[formatKey];
  return `You are the head of social media for Berri (${BRAND.url}), a nutrition web app that tracks vitamins, minerals and gut health instead of calories. People describe their meals in plain words (a rough guess is fine), Berri shows which nutrients they've covered, then suggests the one small change that helps most. Berri's promise: no calorie counting, no diet rules, no shame.

Voice: warm, curious and practical, like a friend who knows nutrition. Short sentences. Plain words. Canadian spelling (fibre, colour). No emojis on slides.

Audience: everyday adults who want to know what their meals are missing in vitamins and minerals. Not dieters. Most are busy, cook simple food, and are tired of diet culture.

${GUARDRAILS}

Today's format: ${f.tag} (main goal on Instagram: ${f.goal}).
Today's topic: "${topic}"

Write a 5-slide Instagram carousel.

SLIDE RULES:
${f.guide}

Every slide has:
- "headline": sentence case (not all caps), max 8 words. On slides 1 and 5 only, wrap the 1-2 most important words in *asterisks* so they show in the brand colour (e.g. "The lentil bowl that tops up your *iron*"). No asterisks anywhere else.
- "body": max 32 words. For lists, put each item on its own line separated by "\\n". No bullet symbols, no markdown, no emojis, no arrows or special symbols.
- "photo_query": a 2-4 word stock photo search for a food photo that matches the slide (e.g. "lentil bowl overhead", "meal prep containers", "healthy breakfast table", "grocery haul", "food flat lay"). Food and kitchens only, no people's bodies, no scales or tape measures.

CAPTION RULES ("caption"):
- Line 1 is a scroll-stopping hook under 110 characters (it shows before "more"). Different wording from slide 1.
- Then 2-4 short lines that add value that is NOT on the slides (a tip, the why, a quick idea).
- Then a clear action: save it, send it to a friend, or comment (match the format goal).
- Then: "See what your meals are missing: link in bio."
- End with one easy question people can answer in a few words.
- 60-120 words total. Grade 6 reading level. Line breaks between parts. At most 2 emojis.
- Never mention articles or blog posts.

"hashtags": exactly 5, always including "#berriapp", plus a mix of mid-size niche tags (e.g. #guthealth #mealprepideas #nutritiontips #eatmoreplants #fibrefirst). No giant generic tags like #food or #healthy, and no weight-loss or diet tags.

"hook": the slide 1 headline repeated.
"topic": exactly "${topic}".`;
}
