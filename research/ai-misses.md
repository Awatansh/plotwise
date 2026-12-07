# AI misses log

Write the submission's Part 4 note from this file. Entries in your own words are best. These are the ones seen so far in session 1.

| # | What the AI said | What was actually true | How it was caught |
|---|---|---|---|
| 1 | The plan suggested checking whether the 4th-revision Bangkok plan had replaced the 2013 one. Secondary sites (CBRE) speak of "proposed 2025 amendments" as if imminent. | The 2013 plan is still in force. The 4th revision is expected mid-2027 and faces a lawsuit. | Checked against dated news (Nation Feb 2026, Thairath) and the Wikipedia citations. |
| 2 | Secondary summaries (CBRE) give red-zone FAR as "8:1 to 10:1" and brown-zone FAR as "6:1 to 8:1", without saying which zone is which. | พ.4 = 8, พ.5 = 10 (OSR 4 % and 3 %). Each zone has an exact number in its own article. | Read ข้อ 21–22 of the Royal Gazette text. |
| 3 | The AI's first plan treated "front setback from road edge or centreline" as one unknown. | It depends on road width (Reg. 55 ข้อ 41: centreline for roads < 10 m, edge for wider roads). For high-rises, Reg. 33 ข้อ 4 overrides it with 6 m from the road and from all boundaries. | Read both regulations. |
| 4 | Generic Thai search queries (in Thai) returned unrelated pages (Arabic PDFs, Wikipedia on destroyers). | Search worked once the queries used the exact Thai regulation titles and a law-library domain (asa.or.th). | Noticed the results were irrelevant and changed the query. |
| 5 | PDF text extraction of the Thai regulations scrambles vowels and tone marks (e.g. "ที ดิ น"). | The numbers survived extraction, but a garbled word could flip meaning, such as ไม่น้อยกว่า ("not less than") vs ไม่เกิน ("not more than"). | Noticed while reading. Spot-check the key figures visually in the PDFs. |
| 6 | The public Overpass API (OSM) was at capacity, and two mirrors returned errors or empty results. A naive script would have reported "0 buildings" as a finding. | Empty means failed, not "no data". | Inspected the raw response, which was an error page. |
