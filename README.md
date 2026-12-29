<h1 align="center">Project Map</h1>

<p align="center"><b>A live map of your project, right beside your Claude Code chat.</b></p>

<p align="center">
  <a href="https://getprojectmap.github.io/"><img src="https://getprojectmap.github.io/readme/hero.jpg" width="100%" alt="A Claude Code chat building a booking app. Beside it, the Project Map panel shows 3 of 5 stages done and about 8 minutes left."></a>
</p>

<p align="center">
  <a href="https://getprojectmap.github.io/">Website</a> &nbsp;·&nbsp;
  <a href="https://getprojectmap.github.io/#film">Watch the 30 second film</a> &nbsp;·&nbsp;
  <a href="#install">Install</a>
</p>

## What it is

When Claude builds something for you, the chat fills with hundreds of lines and you lose track of where it is. Project Map adds a small panel beside the chat that answers four questions in one look:

- **What is happening now?** The stage and the step Claude is working on.
- **What comes next?** The whole plan, with finished steps ticked off.
- **How long is left?** A clock that counts down, and shows how long each stage took.
- **How does it all fit together?** The life cycle, a drawing of the parts, and what each part is built with.

It opens by itself when Claude has a plan. It is free and open source.

## The real panel

One example project, from the first step to the last:

<p align="center">
  <img src="https://getprojectmap.github.io/readme/panel.gif" width="400" alt="The real panel at five moments: 0 of 5 done, 2 of 5 done, waiting for you, 3 of 5 done, and all done in 43 minutes">
</p>

| Mark | Meaning |
| --- | --- |
| ✓ green | Done |
| ■ orange | Happening now |
| ■ blue | Waits for you |
| □ | Comes later |

## Install

In Claude Code, type:

```
/plugin install project-map --marketplace getprojectmap/project-map
```

Press `y` to add it, then choose where to install it. You need no account, no key and no other plugin.

Then ask for something with a few steps. Three to try:

```
Build me a small booking page for a hair salon, then test it.
```

```
Find out why my tests fail, fix them, and run them all again.
```

```
Plan a move from JavaScript to TypeScript. Show me the plan before you start.
```

## Use

| You do | What happens |
| --- | --- |
| Type `/map` | Shows or hides the panel |
| Click a stage | Opens or folds its steps |
| Click a heading | Folds that part |
| Press `Esc` | Takes you back to typing |

## How it measures

Some numbers are measured and some are guesses:

| You see | Where it comes from |
| --- | --- |
| `took 9 min` | **Measured.** A clock runs from the start of the stage to its end |
| `about 19 min left` | **A guess.** Claude's estimate for each open stage, added up and counted down |
| `3 of 5 done` | **Reported.** A stage is done when Claude says it is done |
| The bar | **Worked out.** Every stage counts the same, and a running stage counts its finished steps |

The clock stops while Claude waits for you, so your lunch break is not counted. The panel shows how far the plan is. It does not check whether the work is good.

## Privacy and cost

- The plugin makes no internet calls and never touches your project's files. It keeps one small file, the map, in the session's temporary folder on your computer.
- It gives Claude one tool, which draws the map, with a note on when to use it. It adds the `/map` command and starts no other programs.
- It uses a little of your Claude plan: a few hundred characters for the first plan, then about ten words for each step.

Questions or problems? [Open an issue](https://github.com/getprojectmap/project-map/issues).

## More

<details>
<summary><b>Other ways to install, update and remove</b></summary>

| Where or what | How |
| --- | --- |
| From any terminal | `claude plugin install project-map --marketplace getprojectmap/project-map` |
| In the desktop app | **+** beside the prompt box, **Plugins**, **Add marketplace**, then `getprojectmap/project-map` |
| Update | `claude plugin update project-map@project-map` |
| Remove | `claude plugin uninstall project-map@project-map` |

</details>

<details>
<summary><b>If something goes wrong</b></summary>

| What you see | What to do |
| --- | --- |
| The panel does not open | Type `/map`. It opens by itself only for work with two or more steps |
| `/map` is not known | Type `/reload-plugins`, or start Claude Code again |
| One line under the prompt instead of a panel | The window is narrow. Make it wider, or type `/map` |
| The time left looks wrong | It is a guess. Tell Claude, and it can correct it |

Tested in the terminal on Windows with Claude Code 2.1.358. It has not been tried on a Mac, on Linux or in the desktop app yet. If it looks wrong there, please [open an issue](https://github.com/getprojectmap/project-map/issues) with a picture.

</details>

<details>
<summary><b>Move the map from your own script</b></summary>

A long render or download can move the map while Claude waits. Claude knows where the map's file is, so ask it for a script that does this:

```python
import json

path = "board.json"  # the full path that Claude was given
board = json.load(open(path, encoding="utf-8"))
stage = board["stages"][2]
stage["percent"] = 40   # really measured, 0 to 100
stage["minutes"] = 6    # what this stage still needs
json.dump(board, open(path, "w", encoding="utf-8"), ensure_ascii=False)
```

The panel follows within two seconds, and the clock keeps running while the script works.

</details>

<details>
<summary><b>Change the code</b></summary>

```
git clone https://github.com/getprojectmap/project-map
claude --plugin-dir ./project-map
claude plugin test ./project-map
```

| File | What is in it |
| --- | --- |
| `hooks/board.ts` | The plan, the clock and every number on the panel |
| `hooks/register.tsx` | The tool, the `/map` command and the drawing |
| `hooks/register.test.tsx` | The tests |
| `types/index.d.ts` | The shape of the map |

</details>

## Licence

MIT. Made by Utkarsh Tiwari, [@utkaxh on X](https://x.com/utkaxh).

Not an Anthropic product.
