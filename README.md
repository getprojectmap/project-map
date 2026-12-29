# Project Map

A live map of your project beside your Claude Code chat. It shows what Claude is doing now, what comes next, how long is left, and how the whole project fits together.

[![The Project Map panel, with the steps, the time left and how the parts connect](https://getprojectmap.github.io/card.jpg)](https://getprojectmap.github.io/)

[Watch the 30 second film and try the panel](https://getprojectmap.github.io/)

## Install

In Claude Code, type:

```
/plugin install project-map --marketplace utkarshalpha/project-map
```

Press `y` to add it, then choose where to install it. Or run this in any terminal:

```
claude plugin install project-map --marketplace utkarshalpha/project-map
```

In the desktop app: **+** beside the prompt box, **Plugins**, **Add marketplace**, then enter `utkarshalpha/project-map`.

## Use

Ask Claude to build, fix or plan something with a few steps. The map opens by itself.

| You do | What happens |
| --- | --- |
| Type `/map` | Shows or hides the map |
| Click a stage | Opens or folds its steps |
| Click a heading | Folds Life cycle, How it works or Built with |

## What is on it

```
✻ Booking app
Online booking for a hair salon

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
3 of 5 done · about 5 min left

✓ Plan                      took 4 min
✓ Design                    took 9 min
✓ Build                    took 22 min
■ Test                      3 min left
  ⎿  ✓ Book a visit
     ■ Try it on a phone
□ Launch                   about 2 min

▾ Life cycle
  Idea → Plan → Design → Build → Launch

▾ How it works
┌─────────┐  ┌────────┐  ┌──────────┐
│ Website │─►│ Server │─►│ Calendar │
└─────────┘  └────────┘  └──────────┘

▾ Built with
  Website   React
  Server    Node
```

- Orange runs now, green is done, blue waits for you.
- The clock runs while Claude works and stands still while it waits for your answer.
- In a narrow window, one line under the prompt stands in for the panel.

## How it works

```
You ask for something
        │
        ▼
Claude writes the plan once ──► the map opens
        │
        ▼
A step starts or ends ──► one short message moves the map
        │
        ▼
The map keeps the time by itself
```

Claude gets one extra tool, `show`. The map is one small JSON file in the session's own temporary folder, and the plugin sends nothing over the internet. A long background script can edit that file to move the map while Claude waits: change `percent`, `minutes` and `note` on a stage, or `state` and `note` on a step.

## Good to know

- It uses a little of your Claude plan. The first plan is a few hundred characters, and each step after that is about ten words.
- Tested in the terminal on Windows with Claude Code 2.1.358. It has not been tried on a Mac or in the desktop app yet. [Tell me](https://github.com/utkarshalpha/project-map/issues) if something looks wrong.
- To remove it: `claude plugin uninstall project-map`

## Change it

```
git clone https://github.com/utkarshalpha/project-map
claude --plugin-dir ./project-map
claude plugin test ./project-map
```

`hooks/board.ts` holds the plan and the clock, `hooks/register.tsx` draws the panel.

## Licence

MIT. Made by Utkarsh Tiwari, [@utkaxh on X](https://x.com/utkaxh). Not an Anthropic product.
