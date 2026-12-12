<script lang="ts">
  // The game's rules as "When ... then ..." cards built from drop-downs.
  import {
    ACTION_TYPES,
    EDGES,
    SCORE_STEPS,
    SCORE_TARGETS,
    SOUND_NAMES,
    TRIGGER_TYPES,
    newAction,
    newRule,
    type ActionType,
    type Rule,
    type TriggerType,
  } from '../lib/project';

  interface Props {
    rules: Rule[];
    enemyName: string;
    /** What the rest of the design has, so each list offers only what can work. */
    lives: number;
    enemyOn: boolean;
    solidWalls: boolean;
    /** True when the second sprite moves by itself, so its speed can change. */
    enemyMoves: boolean;
    /** How many screens the game has. */
    screens: number;
    /** Gaps between background rows, which the second sprite's shot needs. */
    rowGaps: boolean;
  }
  let { rules = $bindable(), enemyName, lives, enemyOn, solidWalls, enemyMoves, screens, rowGaps }: Props = $props();

  const name = $derived(enemyName.trim() || 'the second sprite');

  const triggerLabel = (type: TriggerType): string =>
    ({
      touch: `the player touches ${name}`,
      shot: `a shot hits ${name}`,
      hit: `a shot from ${name} hits the player`,
      fire: 'the fire button is pressed',
      timer: 'time passes',
      'no-lives': 'there are no lives left',
      score: 'the score reaches',
      wall: 'the player bumps into a wall',
      edge: 'the player reaches the',
      place: 'the player reaches the goal',
    })[type];

  const actionLabel = (type: ActionType): string =>
    ({
      score: 'add to the score',
      'lose-life': 'lose a life',
      'player-home': 'send the player back to the start',
      'enemy-home': `send ${name} back to its start`,
      'enemy-random': `move ${name} to a random place`,
      sound: 'play a sound',
      'game-over': 'end the game',
      'gain-life': 'gain a life',
      flash: 'flash the screen',
      'goal-random': 'move the goal to a random place',
      'enemy-faster': `make ${name} faster`,
      'enemy-slower': `make ${name} slower`,
      shoot: 'fire a shot',
      'enemy-shoot': `${name} fires a shot at the player`,
      'next-screen': 'go to the next screen',
    })[type];

  const scores = $derived(rules.some((r) => r.then.some((a) => a.type === 'score')));
  const shoots = $derived(rules.some((r) => r.then.some((a) => a.type === 'shoot')));
  const enemyShoots = $derived(rules.some((r) => r.then.some((a) => a.type === 'enemy-shoot')));
  /** Offered even when it cannot run yet, so people find it: the card then says what to change. */
  const NEEDS_GAPS = 'the background rows are joined, which uses up the second shot (tick "Gaps between rows" on the Screen tab)';

  /** Why a "When" cannot work in this design yet, or null if it can. */
  const triggerProblem = (type: TriggerType): string | null => {
    if (type === 'touch' && !enemyOn) return `${name} is switched off on the Sprites tab`;
    if (type === 'no-lives' && lives === 0) return 'the game has no lives (set them above the rules)';
    if (type === 'wall' && !solidWalls) return 'walls are not solid (tick it on the Screen tab)';
    if (type === 'score' && !scores) return 'no rule adds to the score yet';
    if (type === 'shot' && !enemyOn) return `${name} is switched off on the Sprites tab`;
    if (type === 'shot' && !shoots) return 'no rule fires a shot yet (add "fire a shot" to a fire-button rule)';
    if (type === 'hit' && !enemyOn) return `${name} is switched off on the Sprites tab`;
    if (type === 'hit' && !enemyShoots) return `no rule makes ${name} fire a shot yet (add it to a timer rule)`;
    if (type === 'hit' && !rowGaps) return NEEDS_GAPS;
    return null;
  };
  /** Why a step cannot work in this rule, or null if it can. */
  const actionProblem = (rule: Rule, type: ActionType): string | null => {
    if ((type === 'lose-life' || type === 'gain-life') && lives === 0) return 'the game has no lives';
    if (rule.when.type === 'no-lives' && type === 'lose-life') return 'there are none left to lose';
    if ((type === 'enemy-home' || type === 'enemy-random' || type === 'enemy-shoot') && !enemyOn) return `${name} is switched off`;
    if (type === 'enemy-shoot' && !rowGaps) return NEEDS_GAPS;
    if (type === 'next-screen' && screens < 2) return 'there is only one screen (add one on the Screen tab)';
    if ((type === 'enemy-faster' || type === 'enemy-slower') && !enemyMoves) return `${name} does not move (choose how it moves on the Sprites tab)`;
    return null;
  };
  // Each list offers what works here, plus whatever the rule already has, so nothing disappears from under it.
  const offered = (problem: string | null) => !problem || problem === NEEDS_GAPS;
  const triggersFor = (rule: Rule) => TRIGGER_TYPES.filter((t) => t === rule.when.type || offered(triggerProblem(t)));
  const actionsFor = (rule: Rule, current: ActionType) => ACTION_TYPES.filter((t) => t === current || offered(actionProblem(rule, t)));
  const problemsIn = (rule: Rule): string[] => {
    const found = [triggerProblem(rule.when.type), ...rule.then.map((a) => actionProblem(rule, a.type))].filter((p): p is string => !!p);
    return [...new Set(found)];
  };
</script>

<div class="cards">
  {#each rules as rule, r (rule.id)}
    <article class="card">
      <div class="line">
        <span class="word">When</span>
        <select bind:value={rule.when.type} aria-label="When this happens">
          {#each triggersFor(rule) as type}
            <option value={type}>{triggerLabel(type)}</option>
          {/each}
        </select>
        {#if rule.when.type === 'score'}
          <select bind:value={rule.when.score} aria-label="Score">
            {#each SCORE_TARGETS as target}<option value={target}>{target}</option>{/each}
          </select>
          <span>(once a game)</span>
        {:else if rule.when.type === 'edge'}
          <select bind:value={rule.when.edge} aria-label="Which edge">
            {#each EDGES as edge}<option value={edge}>{edge} edge</option>{/each}
          </select>
        {/if}
        {#if rule.when.type === 'timer'}
          <span>every</span>
          <input
            class="seconds"
            type="number"
            min="1"
            max="60"
            value={rule.when.seconds}
            oninput={(e) => {
              const n = Number((e.currentTarget as HTMLInputElement).value);
              if (Number.isFinite(n) && n >= 1) rule.when.seconds = Math.min(60, Math.round(n));
            }}
            onblur={(e) => {
              (e.currentTarget as HTMLInputElement).value = String(rule.when.seconds);
            }}
            aria-label="Seconds"
          />
          <span>{rule.when.seconds === 1 ? 'second' : 'seconds'}</span>
        {/if}
        <button type="button" class="quiet small remove" onclick={() => rules.splice(r, 1)}>
          Delete rule
        </button>
      </div>

      {#each rule.then as action, a (action)}
        <div class="line then">
          <span class="word">{a === 0 ? 'then' : 'and'}</span>
          <select bind:value={action.type} aria-label="Do this">
            {#each actionsFor(rule, action.type) as type}
              <option value={type}>{actionLabel(type)}</option>
            {/each}
          </select>
          {#if action.type === 'score'}
            <select bind:value={action.points} aria-label="Points">
              {#each SCORE_STEPS as points}
                <option value={points}>{points} {points === 1 ? 'point' : 'points'}</option>
              {/each}
            </select>
          {:else if action.type === 'sound'}
            <select bind:value={action.sound} aria-label="Sound">
              {#each SOUND_NAMES as sound}
                <option value={sound}>{sound}</option>
              {/each}
            </select>
          {/if}
          {#if rule.then.length > 1}
            <button type="button" class="quiet small icon" onclick={() => rule.then.splice(a, 1)} aria-label="Remove this step">×</button>
          {/if}
        </div>
      {/each}

      {#each problemsIn(rule) as problem}
        <p class="problem">This part will not run: {problem}.</p>
      {/each}
      <button type="button" class="quiet small add" onclick={() => rule.then.push(newAction('sound'))}>+ and…</button>
    </article>
  {:else}
    <p class="empty">No rules yet. Without rules, nothing happens when things touch.</p>
  {/each}

  <button type="button" onclick={() => rules.push(newRule('touch'))}>+ Add a rule</button>
</div>

<style>
  .cards {
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: flex-start;
  }
  .card {
    width: 100%;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-left: 4px solid var(--accent);
    border-radius: 10px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
  }
  .line.then {
    padding-left: 12px;
  }
  .word {
    font-weight: 600;
    min-width: 42px;
  }
  .remove {
    margin-left: auto;
  }
  .icon {
    padding: 2px 9px;
    font-size: 16px;
    line-height: 1.1;
  }
  .add {
    align-self: flex-start;
    margin-left: 12px;
  }
  .seconds {
    width: 64px;
    padding: 5px 8px;
  }
  select {
    max-width: 100%;
  }
  .problem {
    margin: 0;
    font-size: 13px;
    color: var(--text-muted);
    border-left: 3px solid var(--accent);
    padding-left: 8px;
  }
  .empty {
    color: var(--text-muted);
    font-size: 14px;
    margin: 0;
  }
</style>
