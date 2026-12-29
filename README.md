# Project Map

**Know where your project is, without reading the whole chat.**

Project Map is a free panel that sits beside your Claude Code chat. When Claude builds something for you, the panel shows what is happening now, what comes next, how long is left, and how the whole project fits together.

<p align="center">
  <img src="https://getprojectmap.github.io/readme/panel.gif" width="400" alt="The real panel during one project, from 0 of 5 stages done, through waiting for you, to all done in 43 minutes">
</p>

<p align="center"><i>The real panel, at five moments of one example project.</i></p>

[Website](https://getprojectmap.github.io/) · [Install](#install) · [Try it](#try-it) · [Read the panel](#read-the-panel) · [How it measures](#how-it-measures) · [Privacy and cost](#privacy-and-cost) · [Problems](#problems)

## Why

A long job fills the chat with hundreds of lines. After ten minutes you cannot tell whether Claude is nearly done, stuck, or waiting for you. The panel answers that in one look.

[![The film's cover: the panel beside a chat, with a play button](https://getprojectmap.github.io/readme/film.jpg)](https://getprojectmap.github.io/#film)

## Install

In Claude Code, type:

```
/plugin install project-map --marketplace getprojectmap/project-map
```

Press `y` to add it, then choose where to install it.

| Where you are | What to do |
| --- | --- |
| Any terminal | `claude plugin install project-map --marketplace getprojectmap/project-map` |
| The desktop app | **+** beside the prompt box, **Plugins**, **Add marketplace**, then `getprojectmap/project-map` |

You need nothing else: no account, no key, no other plugin.

## Try it

Ask for something with a few steps, for example:

```
Build me a small booking page for a hair salon, then test it.
```

The panel opens by itself when Claude has a plan.

| You do | What happens |
| --- | --- |
| Type `/map` | Shows or hides the panel |
| Click a stage | Opens or folds its steps |
| Click a heading | Folds **Life cycle**, **How it works** or **Built with** |
| Press `Esc` | Takes you from the panel back to typing |

If you close the panel, it stays closed until you type `/map`.

## Read the panel

<p>
  <img src="https://getprojectmap.github.io/readme/working.png" width="265" alt="2 of 5 done, about 19 minutes left, the Build stage is open">
  <img src="https://getprojectmap.github.io/readme/waiting.png" width="265" alt="3 of 5 done, waiting for you, a blue square beside Take a test payment">
  <img src="https://getprojectmap.github.io/readme/done.png" width="265" alt="All done, took 43 minutes">
</p>

<p><i>Working, waiting for you, and finished.</i></p>

| Mark | Meaning |
| --- | --- |
| ✓ green | Done |
| ■ orange | Happening now |
| ■ blue | Waits for you: a yes, a choice, or something only you can do |
| □ | Comes later |

From top to bottom:

| Part | What it tells you |
| --- | --- |
| Title and goal | What is being built, and for whom |
| Bar and the line under it | How much is done, and how long is left |
| Stages and steps | The plan. The stage that is running is open, the others are folded |
| Life cycle | Where the whole project is, from idea to launch |
| How it works | A small drawing of the parts and how they connect |
| Built with | Which technology each part uses |

The last three show only when a project has several parts. A small fix gets a small map.

## How it measures

Some numbers are measured and some are guesses. This is which is which.

| You see | Where it comes from | Measured or a guess |
| --- | --- | --- |
| `3 of 5 done` | The stages Claude has finished | Reported by Claude |
| The bar | Every stage counts the same. A finished one is full. A running one counts its finished steps, so 2 of 3 steps is two thirds of that stage | Worked out from the plan |
| `took 9 min` | A clock from the moment the stage starts until it ends | **Measured** |
| `about 19 min left` | Claude's guess for each open stage, added up, then counted down by the clock | A guess |
| `40%` beside a stage | A script that knows its real progress, such as a render or a download | **Measured** by that script |
| `taking longer than planned` | The guessed time is used up and the work goes on | A fact about the guess |

**The clock is fair.** It runs while Claude works and stops while Claude waits for you. If you leave for lunch in the middle of a question, lunch is not counted. If a script is still moving the map in that time, the clock keeps running, because work is still going on.

**The guess gets better.** The time left is set again whenever a stage ends, the plan changes, or Claude corrects its guess.

**What it cannot tell you.** The panel shows how far the plan is. It does not check whether the work is good. A stage is done when Claude says it is done.

## How it works

```
You ask for something
        │
        ▼
Claude writes the plan once ──► the panel opens
        │
        ▼
A step starts or ends ────────► one short message moves the map
        │
        ▼
The panel keeps the time by itself
```

The plugin gives Claude one extra tool, `show`. The map is one small JSON file in the session's own temporary folder. The panel reads that file every two seconds and draws it. In a window too narrow for the panel, one line under the prompt stands in for it.

### Move the map from your own script

A long render or download can move the map while Claude waits. Claude is told where the file is, so you can just ask for a script that keeps the map up to date. It does this:

```python
import json

path = "board.json"  # the full path that Claude was given
board = json.load(open(path, encoding="utf-8"))
stage = board["stages"][2]
stage["percent"] = 40   # really measured, 0 to 100
stage["minutes"] = 6    # what this stage still needs
json.dump(board, open(path, "w", encoding="utf-8"), ensure_ascii=False)
```

`state` and `note` on a step work the same way. The panel follows within two seconds.

## Privacy and cost

- **Nothing leaves your computer through this plugin.** It makes no internet calls and starts no programs. It reads and writes one file, the map.
- **It never touches your project's files.**
- **It uses a little of your Claude plan.** The first plan is a few hundred characters, and each step after that is about ten words. Keeping the time and drawing the panel use nothing.

## Problems

| What you see | What to do |
| --- | --- |
| The panel does not open | Type `/map`. It opens for work with two or more steps, not for short answers |
| `/map` is not known | Type `/reload-plugins`, or start Claude Code again |
| One line under the prompt instead of a panel | The window is narrow. Make it wider, or type `/map` |
| The time left looks wrong | It is a guess. Tell Claude, and it can correct it |
| Something else | [Open an issue](https://github.com/getprojectmap/project-map/issues) with a picture of the panel |

Tested in the terminal on Windows with Claude Code 2.1.358. It has not been tried on a Mac, on Linux or in the desktop app yet, so a report from there helps a lot.

To get a newer version: `claude plugin update project-map@project-map`<br>
To remove it: `claude plugin uninstall project-map@project-map`

## Change it

```
git clone https://github.com/getprojectmap/project-map
claude --plugin-dir ./project-map
claude plugin test ./project-map
```

| File | What is in it |
| --- | --- |
| `hooks/board.ts` | The plan, the clock and every number on the panel |
| `hooks/register.tsx` | The tool, the `/map` command and the drawing |
| `hooks/register.test.tsx` | 24 tests |
| `types/index.d.ts` | The shape of the map |

## Licence

MIT. Made by Utkarsh Tiwari, [@utkaxh on X](https://x.com/utkaxh).

Not an Anthropic product.
