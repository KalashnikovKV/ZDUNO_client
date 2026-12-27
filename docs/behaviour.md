# How the app behaves

Details for those who change the app or want to know why it did what it did.

- [Cover](#cover)
- [Questions and answers](#questions-and-answers)
- [Handing in and time](#handing-in-and-time)
- [Result](#result)
- [Network and server refusals](#network-and-server-refusals)
- [What is kept on the device](#what-is-kept-on-the-device)
- [nginx](#nginx)

## Cover

- The code can be typed in any case, with or without a hyphen: `M93-R3A`. The link in the QR code leads to `/q/M93R3A`.
- It shows the company, the number of questions, the time limit, the pass mark and a "Marks" line that says when marks will be shown.
- The organizer can ask for an ID next to the name, for example "Employee number". It is a second required field under the organizer's own label. On the sheet the ID stands under the name; the projector does not show it.
- If the device has an earlier sheet of this quiz, an open one can be continued, and a handed-in one shows its score and a link to the result. While the server hides the marks, the cover says "Handed in, marks after the quiz closes" and reads the sheet again every time it is opened.

## Questions and answers

Case, extra spaces and a full stop at the end of a typed answer do not matter.

**A mark after every answer (`instant`).** An answer is marked with the Mark answer button and becomes final. Keyboard focus stays on the mark, Tab leads to the next question.

**Answers save themselves (`on_hand_in`, `after_close`).** An option is sent at once, text after a pause of 0.7 s or when the person leaves the field. Until the sheet is handed in, an answer can be changed or cleared.

- There is a quiet status under the question: "Saving…", "Saved", "Cleared", or "Not saved" with the server's words and a "Try again" button.
- Requests go one at a time for the whole sheet, the last choice wins, and a choice equal to the saved one is not sent.
- After a `429` saving waits 15 s and continues by itself. Without a network the answer waits for "Try again", the next choice or the connection to return.

## Handing in and time

- If someone picked an answer but forgot to press Mark answer, the app says how many such answers there are when they hand in, and marks them together with handing in. The "Show the first unmarked answer" button leads back to the first one.
- Such answers are sent one by one. If the server refuses one (for example, because of a hidden character in the text), the sheet is not handed in: the server's words are under the field, and the number of the question with a button to it is at the bottom.
- On a `429` or without a network sending stops, the choices stay in place and handing in can be repeated.
- The browser does not close a page with unsaved answers without asking.
- The timer corrects for the difference between clocks at the moment the server responds, so neither a wrong phone clock nor a cache adds time. It turns red 30 seconds before the end.
- At 0:00 the questions close and the sheet is handed in by itself. If the network fails, handing in is repeated.

## Result

- It says how the sheet ended: "Handed in after 3 min", "Time ran out" or "The organizer closed the quiz before you handed it in". The server records this.
- If there is a pass mark, the server says "Passed" or "Not passed". The "Start again" button is there only while the quiz is open.
- A person can erase their own handed-in sheet: "Delete my sheet" on the result screen and on the cover. The dialog says what will be gone: the name, the answers and the score, for the organizer too. A file the organizer has already downloaded stays with them.

## Network and server refusals

- If the network is gone, the sheet stays on the screen with "You are offline" at the top.
- A wrong code, a closed quiz, a sheet from another device and a sheet removed by the organizer each have their own screen.
- When the server refuses a name or an ID, its words are under the field. On a `429` one can see which limit was hit and how long to wait: these are the server's words.
- A quiz takes up to 5000 sheets. After that the cover says, in the server's words, that there is no room and a new code is needed; sheets that have been started work as usual.

## What is kept on the device

`localStorage` holds only the ids and tokens of the last 20 sheets of this browser, without answers.

| Sheet                                                      | How long it is remembered         |
| ---------------------------------------------------------- | --------------------------------- |
| open                                                       | a day, one per code               |
| handed in                                                  | two hours                         |
| handed in, while marks are hidden until the quiz is closed | seven days, to come back for them |
| deleted by the participant or the organizer                | forgotten at once                 |

On a shared phone there are "Not you? Forget this sheet" on the cover and "Forget all sheets on this device" on the code page. If storage is not available (private mode), the sheet lives in the memory of the tab.

## nginx

- CSP `default-src 'self'` without `unsafe-inline`, `frame-ancestors 'none'`. Also `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`.
- Source maps are for local debugging only: the bundle does not refer to them and the Docker image removes them.
- The build is served with gzip. API responses are not compressed: they contain tokens next to text typed by a person (protection against BREACH).
- `index.html` is not cached; files with a hash in their name are cached for a year.
- Behind a TLS terminator or a load balancer, uncomment the `set_real_ip_from` / `real_ip_header` block in `nginx/default.conf` and give the CIDR of the proxy. Otherwise all clients share one request limit.
