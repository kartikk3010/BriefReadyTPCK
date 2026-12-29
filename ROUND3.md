# Completed Features
- Gemini-based analysis into Confirmed / Unclear / Missing items
- Quotes checked against the original text; unmatched ones are discarded
- Highlighted quotes, editable draft brief, prioritised client questions, copy buttons
- Sample requests, fallback model, safe error messages
- API key kept on the server only
- Input validation, 5000-character limit, per-visitor and total rate limits
- CORS allow-list and security headers
- Automated backend tests

# Round 3 Improvement Plan
1. Let the user enter client answers and regenerate the brief.
2. Export the brief as PDF / share link.
3. Saved history with user login.
4. Test and improve Hindi, Marathi and Hinglish requests.
5. GitHub Actions to run tests and build on every push.
6. Shared rate-limit store (limits are now in memory and reset on restart).
7. Do not call the AI automatically on page load (saves quota).
8. Highlight repeated quotes correctly and remove unused code.
