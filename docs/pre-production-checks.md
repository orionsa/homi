# Pre-production checks

Checks that only a **real phone** can answer. Day-to-day testing happens on a laptop, where dev tools can show any phone screen size, so these are saved here and done together in one round.

**Only the manual check waits; the work doesn't.** Every feature is still built for phones in full, in its own task: the camera, the share sheet, the keyboard, the installed app. Its automated tests run as usual. What waits for this list is only the owner's check on a real phone.

The plan:

1. When there is a version worth testing, deploy it to production on Vercel.
2. Install Homi on a phone (iPhone and Android, if you have both) from the production address.
3. Go through this list on the installed app, noting what fails.
4. Fix everything that failed in one session, then tick what passed.

**What goes here:** anything that needs the phone itself or the installed app, for example:
- the camera and the camera roll;
- the share sheet;
- which on-screen keyboard opens;
- installing the app, and how it behaves once installed (full screen, the status bar, the home-indicator area at the bottom);
- signing in from the installed app;
- coming back to the app after the screen was locked or another app was open;
- notifications.

**What doesn't go here:** how a screen looks or lays out at phone size. Dev tools on the laptop show that, so those checks stay in each pull request's "How to test".

**Release switches:** production hides unfinished features behind their release switch ([runbooks/release-switches.md](runbooks/release-switches.md)). A check can only be done once its feature's switch is on in production. Each check names its switch ("none" means it is always on).

Claude adds a check here, in the same pull request, whenever a task has a manual step that needs a real phone (CLAUDE.md, "Phone-only checks"). Ticked checks stay, with the date they passed, until the feature changes again.

**Round 1, closed 2026-12-26 by the product owner.** Every switch is on in production, and in the owner's testing there "everything seems to be working". The 22 checks below are ticked on that overall result, not on a recorded pass for each one. Checks added after this date start unticked.

## Installing and opening

- [x] **Install on iPhone.** Safari → Share → Add to Home Screen. The icon is Homi's and the name is "Homi". It opens full screen, with no Safari bar. *(spec 001, T035; switch: none)*
- [x] **Install on Android.** Chrome → Install app. Same result as on iPhone. *(spec 001, T035; switch: none)*
- [x] **Status bar colour.** In the installed app, change the theme in Profile (light, dark): the phone's status bar follows. *(spec 001, AC-4.3; switch: none)*
- [x] **Bar and loading screen in the new look.** In the installed app, the phone's status bar has the page's own tinted background, in light and in dark mode, and so does the screen that shows while the app opens (always the light one). A phone may keep the old white loading screen until Homi is installed again. *(spec 012, T011, AC-1.6; switch: `look`)*
- [x] **Clear of the home indicator.** In the installed app on an iPhone with no home button, the floating "+" and the bottom of every screen sit above the home indicator, not under it. *(spec 006; switch: none)*
- [x] **Sign in from the installed app.** Sign out, then "Sign in with Google" from the installed app. You come back into the app signed in, not into a browser tab. *(spec 001, T019; switch: none)*

## Google Sheets export

- [x] **Connecting Google Drive from the installed app.** In the installed app, Money → Settings → "Export to Google Sheets" → "Connect Google Drive". After you allow it on Google's screen you're back in the installed app, not in a browser tab, and it says "Connected as" with your address. *(spec 011, T007, AC-1.2; switch: `finance` and `export`)*
- [x] **Opening the spreadsheet from the installed app.** Tap "Export now", then "Open in Google Sheets": the spreadsheet opens in the Google Sheets app or the browser, and you can come back to Homi. *(spec 011, T009, AC-1.4; switch: `finance` and `export`)*

## Google Sheets import

- [ ] **Choosing a spreadsheet from the installed app.** In the installed app, Money → Settings → "Import from Google Sheets" → "Choose a spreadsheet". After you choose one on Google's page you're back in the installed app, not in a browser tab, and it shows the spreadsheet's name and tabs. *(spec 015, T002, AC-1.1; switches: `finance` and `import`)*

## Google Calendar

- [ ] **Connecting Google Calendar from the installed app.** In the installed app, Profile → "Google Calendar settings" → "Connect Google Calendar". After you allow it on Google's screen you're back in the installed app, not in a browser tab, and it says "Connected as" with your address. *(spec 013, T006, AC-1.2; switches: `tasks` and `calendar`)*
- [ ] **Opening an entry from the Google Calendar app.** In the phone's Google Calendar app, open an entry of the "Homi" calendar and tap its link: the appointment or event opens in Homi, and you can come back to the calendar. *(spec 013, T009, AC-2.6; switches: `tasks` and `calendar`)*

## Telegram

- [ ] **Connecting Telegram from the installed app.** In the installed app, Profile → "Telegram settings" → "Connect Telegram": the Telegram app opens on the Homi bot. Tap Start, and it greets you by name. Back in Homi the screen says "Connected". On iPhone and on Android. *(spec 016, AC-1.4; switch: `assistant`)*
- [ ] **Scanning the code from a computer.** On a computer, "Connect Telegram" shows a code. Scan it with the phone's camera: Telegram opens on the bot, and Start connects. *(spec 016, AC-1.4; switch: `assistant`)*
- [ ] **Opening Homi from the bot.** Write something to the bot on the phone and tap "Open in Homi": the thing you added opens, after signing in if you're asked. *(spec 016, AC-2.10; switch: `assistant`)*

## Photos

- [x] **Profile and house photos.** In Profile and in house settings, choose a large photo from the camera roll, then take one with the camera. Each shows quickly, and is sharp but small once saved. *(spec 002, T006 and T008; switch: none)*
- [x] **Photos on a task and an event.** Add a photo to a task with the camera, and another from the camera roll; add one to an event. Each thumbnail shows, and tapping it opens it full size. *(spec 007, T016, PR #124; switch: `tasks`)*
- [x] **A document's photo from the camera roll.** Open a document that isn't an ID document (for example car insurance), Edit, attach a file and choose a photo from the camera roll; save. Its page shows the photo's name and a small size, and "Open" shows it sharp. *(spec 010, T014, PR #149; switch: `documents` and `tasks`)*
- [x] **Opening a document's PDF from the installed app.** In the installed app, open a document with a PDF and tap "Open": the PDF shows in the phone's viewer, and you can come back to Homi. *(spec 010, T014, AC-8.2, PR #149; switch: `documents` and `tasks`)*

## Keyboard and sharing

- [ ] **Pasting a shopping list.** Copy a list with one item per line from WhatsApp or Notes and paste it into a shopping list's add field: every line is its own item, and "Add … items" counts them. Then type two items: the keyboard's Enter key makes a new line and adds nothing. On iPhone and on Android. *(spec 014, T004, AC-1.1; switches: `shopping` and `finance`)*
- [x] **Amount keypad.** In money's quick add, tap the amount field: the keypad has a decimal point, on iPhone and on Android. *(spec 003, T006; switch: `finance`)*
- [x] **Sharing an invite link.** Members → invite: "Share" opens the phone's share sheet with the link, and sending it in a chat app works. *(spec 002, T011; switch: none)*

## Coming back to the app

- [x] **Shopping list after a break.** Open a shopping list on the phone, then lock the screen (or switch to another app). Add an item from another device. Come back: the item is there within a few seconds, without pulling to refresh. Repeat with flight mode on, then off. *(spec 005, T009, AC-1.6; switch: `shopping`)*
- [x] **Today's minutes after a break.** With an appointment later today within the hour, open Today in the installed app: the coloured card counts the minutes. Lock the phone for a few minutes and come back: the minutes are right straight away, or the card has moved on to the next thing if it started. *(spec 012, T005, AC-3.3; switches: `tasks` and `look`)*

## Notifications

- [x] **Allow notifications on iPhone.** Install Homi on the home screen, open it from there, go to Profile → Notifications (or the "Install and notifications" step) and tap "Turn on for this device" / "Allow notifications". iPhone asks; allow it. "Notifications are on" arrives as a phone notification. In Safari (not installed), the step says to add Homi to the home screen first, with no Allow button. *(spec 008, T006, AC-1.2, AC-1.3; switch: `notifications`)*
- [x] **Allow notifications on Android.** In Chrome, without installing, allow notifications from the step: the test notification arrives. Install the app, open it, turn on for this device there too: it arrives in the installed app. Profile → Notifications counts two devices. *(spec 008, T006, AC-1.3, AC-1.6, AC-1.7; switch: `notifications`)*
- [x] **The test notification on the lock screen.** In the installed app, Profile → Notifications → "Send a test", then lock the phone at once: "Notifications are on" shows on the lock screen. Tapping it opens Homi at Profile → Notifications. *(spec 008, T006, AC-1.3; switch: `notifications`)*
- [x] **Buttons on an Android notification.** As adult 1, assign a task to adult 2. On adult 2's Android phone, tap Accept on the notification without opening Homi: a short "Accepted: …" notification follows, and adult 1 gets "… accepted". Assign another, reassign it to adult 1 before adult 2 answers, then tap Accept on the old notification: it says the task was given to someone else, and nothing changes. *(spec 008, T012, AC-3.8; switch: `notifications`)*
- [x] **Tapping a notification on iPhone.** iPhone shows no buttons: tap the "asked you to take" notification. Homi opens the task with Accept and Decline at the top, and the notification is read in the list. *(spec 008, T012, AC-2.6, AC-3.9; switch: `notifications`)*
- [x] **A reminder on a locked phone.** Add an appointment for yourself starting in about 10 minutes, with the reminder "At the time", and lock the phone: within 5 minutes of its time "Reminder: …" shows on the lock screen. Tapping it opens the task. *(spec 008, T014, AC-4.2; switch: `notifications`)*
