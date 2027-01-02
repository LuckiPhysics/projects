# Meeting sign-up

Students sign up on a Google Sheet that shows the last two school days (locked for students), today and the next few. A private "Meeting Log" spreadsheet holds the schedule, the script and the history.

`Code.gs` is pasted by hand into the **private** spreadsheet (Extensions > Apps Script), never into the sheet students edit. Anyone who can edit a spreadsheet can open its script.

## Set up
1. In the private spreadsheet, open Extensions > Apps Script.
2. Replace everything in the editor with `Code.gs` and save.
3. Choose `setUp` in the toolbar, press Run, and approve the permissions.
4. Reload the spreadsheet. A Meetings menu appears.
5. Meetings > Import old tabs into Log brings in past sign-ups and their colors.

## Everyday use
- On the sign-up sheet, color a name yellow (seen), green (showed up) or red (no-show). The Log picks up the color overnight.
- The last two school days stay on the sheet so names can be colored late. After that, change the status in the Log tab. An uncolored name stays in the Log as "Signed up".
- Settings tab: change how many past and upcoming days show.
- Changes tab: absences, subbing, or a free period on one date. Fill in date, time and status.
- Student Lookup tab: type a name to see that student's history.

## New semester or year
- Calendar tab: replace the dates and Maroon/Gold letters (M or G; blank means no school).
- Weekly Schedule tab: update busy and free periods.

Keep student names and spreadsheet links out of this repository.
