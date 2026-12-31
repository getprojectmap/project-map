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

- **What is happening now?** The stage and the step Claude is working on, and under it what Claude does this minute.
- **What comes next?** The whole plan, with finished steps ticked off.
- **How long is left?** A clock that counts down, and shows how long each stage took.
- **How does it all fit together?** The life cycle, a drawing of the parts, and what each part is built with.

It is there from the start of every chat and fills in when Claude has a plan. Close the chat, or lose it to a crash, and it comes back where you stopped. It is free and open source.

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

The panel opens at once. If you added it in the middle of a chat, type `/reload-plugins` and carry on: with your next message, whatever it says, Claude puts the work of that chat on the map.

In a new chat, tell Claude what you want to do, in your own words. When it takes a few steps, they show up in the panel. If you only want to try it, three to copy:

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
| Close the panel during work | It stays closed for that work, and opens again when new work starts |
| Close the panel while it is empty | It stays away from new chats until there is work to show. `/map` undoes that |
| Ask for something more, also for later | It gets a step of its own on the map at once. What is for later waits under `Later` |
| Reopen a chat, also after a crash | The map is back at the same step. The time in between is not counted |
| Press `←` to leave a chat in the background, then open it again | The map is there, and it kept moving while you were away |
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
| `Run the tests · 3 min` | **Seen.** The line under the running step. The panel sees by itself what Claude does, so the line is right even when Claude forgets the map |
| `In the background · 6 min` | **Seen.** A job Claude left running, such as a long build, from its start to its end. Its step stays open while Claude goes on with the next one. A helper you start yourself, with `/fork` or with `f` after a `/btw` question, shows the same way |
| A step that changes when Claude stops | **Checked.** When Claude stops and the map may be behind, the panel asks Claude once, out of sight, and puts the steps right |
| The bar | **Worked out.** Every stage counts the same, and a running stage counts its finished steps |

The clock stops while Claude waits for you, so your lunch break is not counted. It goes on while a job that Claude started runs in the background, such as a long build. The panel shows how far the plan is. It does not check whether the work is good.

## Privacy and cost

- The plugin makes no internet calls and never touches your project's files. The map stays on your computer: in the chat's own history, in the plugin's own data, where a copy is thrown away after a month without use, and as a small file in the chat's temporary folder, if there is one.
- It gives Claude one tool, which draws the map, with a note on when to use it. It adds the `/map` command and starts no other programs.
- When it joins a chat that is already under way, it adds one short note for Claude to your next message, once: put the work of this chat on the map, if there is any. You do not see the note in the chat.
- While a map is up, it adds one line for Claude to each of your messages: put new work on the map before you start on it. When Claude has worked for five minutes without moving the map, or when your message or the end of a background job may have settled the step on it, it adds one more: move the map if that step is over. You do not see these lines in the chat either.
- When Claude stops and the map may be behind, the plugin asks Claude one question beside the chat: is the map right? The answer puts the steps right. Neither the question nor the answer shows in the chat, and nothing leaves your computer but that one request to Claude, the same way as your own messages. It is asked at most once per stop, and only when the map may be behind: Claude changed something or you wrote since the map last moved, or a step still shows as running. It is never asked while the panel is closed: `/map` turns it off with the panel.
- To show what Claude does this minute, it reads the short description that Claude gives each of its actions, such as "Run the tests". It shows it, and does not keep it.
- It uses a little of your Claude plan: a few hundred characters for the first plan, then about ten words for each step. The question when Claude stops reads the chat once more, at the low price of what Claude Code already has at hand. By our own count on seven long chats that added between 0.3 and 6 % to what they used.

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
| The panel does not open | Type `/map`. If you once closed it while it was empty, it waits for work with two or more steps |
| `/map` is not known | Type `/reload-plugins`, or start Claude Code again |
| A short message or one line instead of a panel | The window is narrow. Make it wider, or type `/map` |
| The time left looks wrong | It is a guess. Tell Claude, and it can correct it |
| The map stands at an old step | It puts itself right when Claude stops, and Claude is reminded while it works. The line under the step still says what it does now. To be quicker, write "update the map" |
| Something you asked with `/btw` is not on the map | A side question is not part of the chat, so neither Claude nor the map sees it. Say it in the chat, or press `f` to fork it: the fork shows as a job in the background |
| A step was ticked or added that should not be | Tell Claude, and it corrects the map. The panel only changes the state of a step or adds one: it never renames or removes any |

Tested in the terminal on Windows with Claude Code 2.1.358. It has not been tried on a Mac, on Linux or in the desktop app yet. If it looks wrong there, please [open an issue](https://github.com/getprojectmap/project-map/issues) with a picture.

</details>

<details>
<summary><b>Move the map from your own script</b></summary>

A long render or download can move the map while Claude waits. Claude knows where the map's file is, so ask it for a script that does this. It needs a chat that has a temporary folder, and most do:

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
