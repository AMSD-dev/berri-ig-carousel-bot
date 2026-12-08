# berri-ig-carousel-bot

Every day at 15:30 UTC (10:30 AM Toronto in winter, 11:30 AM in summer), GitHub Actions makes a 5-slide Instagram carousel and a caption for [Berri](https://berriapp.ca), then uploads them to a dated folder in Google Drive. You can also run it by hand from the Actions tab.

Gemini writes the slides and caption, Unsplash supplies the food photos, and `@napi-rs/canvas` draws the 1080x1350 slides.

## Weekly content rotation

Berri tracks vitamins, minerals and gut health rather than calories, so posts lead with nutrients. Calorie counts never appear.

| Day | Format | Goal | Slides |
| --- | --- | --- | --- |
| Mon | MEAL BLUEPRINT: one meal with ingredients, steps and its key nutrients | Saves | Photos |
| Tue | MYTH vs FACT | Shares | Photo cover, plain inside |
| Wed | THIS OR THAT: guess which food has more of a nutrient, then the reveal | Comments | Photo cover, plain inside |
| Thu | SMART SWAPS: 3-4 swaps for one situation | Saves + shares | Photo cover, plain inside |
| Fri | 7-DAY CHALLENGE: a habit to do with a friend | Shares + tags | Photos |
| Sat | LOGGING 101: a practical logging skill, plus how Berri helps | Saves | Photo cover, plain inside |
| Sun | MINDSET: consistency over perfection, ends with one rule | Shares | Photos |

## Where to change things

- **Brand colours, fonts, wordmark:** `BRAND` at the top of `content.js`.
- **Formats, topics, weekly schedule:** `FORMATS` and `WEEKLY_SCHEDULE` in `content.js`.
- **Content rules (no calorie targets, no medical advice, and so on):** `GUARDRAILS` in `content.js`.
- **Slide design:** `renderSlidePng` in `index.js`.
- **Sample posts used by preview mode:** `preview-samples.js`.
- **Run time:** the `cron` line in `.github/workflows/carousel.yml`.

`history.json` keeps track of which topics each format has used. Once a format has used all of its topics, it starts again from the top.

## Brand

Colours come from the berriapp.ca home page: blush background `#F8F0EC`, terracotta-to-sand gradient `#CA8161` to `#DEBD9D`, and dark brown text `#3C302A`. Body text uses a slightly darker version of the site grey (`#6F5C53`), so it's easy to read on a phone.

Fonts are in `assets/`: Cormorant Garamond for headings and Inter for body text (both free Google Fonts, licences included). On the first and last slide, Gemini wraps one or two key words in `*asterisks*`, and those words are drawn in the brand colour, the same way "Berri" is on the website.

## Run it yourself

- `npm run preview` draws the sample posts into `preview_output/` without calling any APIs. Each format also gets an `overview.png` that shows all 5 slides side by side.
- `FORMAT=myth npm start` makes a full post in one chosen format, using the real APIs and the Drive upload.

Secrets: `GEMINI_API_KEY`, `UNSPLASH_ACCESS_KEY`, `GDRIVE_FOLDER_ID`, `GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`, `GDRIVE_REFRESH_TOKEN`.

Before posting, read the numbers in the caption file once. They should be rough and sensible for the serving size.
