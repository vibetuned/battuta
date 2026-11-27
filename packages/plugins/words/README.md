# Words lanes

Two lanes for the words of a score: **text directions** below the staff
(*dolce*, *cresc.*, *sempre legato*) and **tempo words** above it (*Lento*,
*Nicht schnell*). Pick one in the status bar's lane box and a text box opens
at the caret; type the words and press Enter.

In the file a direction is a `<dir place="below">` and a tempo word a
`<tempo place="above">`, each hung on its event by `startid`.

## Turning it on and off

The plugin is on by default and loads nothing until one of its two lanes is
picked. Turn it off in the shortcut editor's **plugins** tab: its two entries
leave the lane box. Words already in a score stay there and stay drawn.

## Keys

The lanes have no key of their own; they are picked from the lane box (F6
reaches the status bar from the keyboard). While a lane is open:

| Key | What it does |
| --- | --- |
| any character, space included | extends the text |
| Backspace | removes the last character |
| Enter | writes the text on the caret's event and moves to the next event |
| ← → | write the text and step one event |
| Esc | writes the text and leaves the lane |

The box opens showing the words the caret's event already has. Leaving it as
it is writes nothing; emptying it takes the words off.

`k` — the editor's flip key — moves a note's direction or tempo word to the
other side of the staff.

## Settings and storage

None. The plugin keeps no setting and stores nothing; what it writes is in
the score.

## What it does not do

- No metronome mark (♩ = 60) inside a tempo word: the score's tempo for
  playback is set in the status bar, as before.
- No extender line after a direction (*cresc. - - -*).
- No formatting: the words are plain text. A direction a file brought with
  bold or italic parts is shown whole; changing it makes it plain.
- One direction and one tempo word per event.

## Guide

The user guide's page on marks has a section on words.
