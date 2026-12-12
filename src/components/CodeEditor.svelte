<script lang="ts">
  // The code editor: CodeMirror (MIT) with colouring for batari Basic and
  // 6507 assembly, marks on lines the compiler complained about, and a note
  // in plain words when the pointer rests on a word Cartwright knows.
  import { onMount } from 'svelte';
  import { basicSetup } from 'codemirror';
  import { Compartment, EditorState } from '@codemirror/state';
  import { EditorView, hoverTooltip, keymap } from '@codemirror/view';
  import { indentWithTab } from '@codemirror/commands';
  import { HighlightStyle, StreamLanguage, syntaxHighlighting, type StreamParser } from '@codemirror/language';
  import { completeFromList } from '@codemirror/autocomplete';
  import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint';
  import { tags } from '@lezer/highlight';
  import {
    ASM_DIRECTIVES,
    ASM_INSTRUCTIONS,
    BASIC_KEYWORDS,
    BASIC_NAMES,
    KIND_LABEL,
    REGISTER_NAMES,
    lookUpWord,
    wordsFor,
  } from '../lib/codewords';
  import type { Language } from '../lib/language';
  import type { Problem } from '../lib/toolchain';

  interface Props {
    value: string;
    language: Language;
    problems: Problem[];
  }
  let { value = $bindable(), language, problems }: Props = $props();

  let holder: HTMLDivElement;
  // Raw, so that Svelte does not wrap the editor in a proxy.
  let view = $state.raw<EditorView | null>(null);

  const number = /^(?:\$[0-9a-fA-F]+|%[01]+|\d+)/;

  const basic: StreamParser<{ assembly: boolean }> = {
    name: 'batari-basic',
    startState: () => ({ assembly: false }),
    token(stream, state) {
      if (stream.sol()) {
        const line = stream.string.trim();
        if (state.assembly) {
          if (line === 'end') state.assembly = false;
        } else if (line === 'asm') {
          state.assembly = true;
        }
        // Anything at the left edge is a label.
        if (/^[A-Za-z_]/.test(stream.string) && !state.assembly) {
          stream.match(/^[\w.]+/);
          return BASIC_KEYWORDS.has(stream.current()) ? 'keyword' : 'labelName';
        }
      }
      if (stream.eatSpace()) return null;
      if (stream.match(';') || stream.match(/^rem\b/)) {
        stream.skipToEnd();
        return 'comment';
      }
      if (stream.match(number)) return 'number';
      if (stream.match(/^[A-Za-z_][\w]*:?/)) {
        const word = stream.current().replace(/:$/, '');
        if (BASIC_KEYWORDS.has(word)) return 'keyword';
        if (REGISTER_NAMES.has(word)) return 'atom';
        if (BASIC_NAMES.has(word)) return 'variableName.special';
        return 'variableName';
      }
      stream.next();
      return null;
    },
  };

  const assembly: StreamParser<unknown> = {
    name: 'dasm',
    token(stream) {
      if (stream.sol() && /^[A-Za-z_.]/.test(stream.string)) {
        stream.match(/^[\w.]+:?/);
        return 'labelName';
      }
      if (stream.eatSpace()) return null;
      if (stream.match(';')) {
        stream.skipToEnd();
        return 'comment';
      }
      if (stream.match(/^"[^"]*"?/)) return 'string';
      if (stream.match(/^#?(?:\$[0-9a-fA-F]+|%[01]+|\d+)/)) return 'number';
      if (stream.match(/^\.?[A-Za-z_][\w.]*/)) {
        const word = stream.current();
        if (ASM_INSTRUCTIONS.has(word.toLowerCase())) return 'keyword';
        if (ASM_DIRECTIVES.has(word.toLowerCase())) return 'meta';
        if (REGISTER_NAMES.has(word)) return 'atom';
        return 'variableName';
      }
      stream.next();
      return null;
    },
  };

  const colours = HighlightStyle.define([
    { tag: tags.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
    { tag: tags.keyword, color: 'var(--code-keyword)', fontWeight: '600' },
    { tag: tags.meta, color: 'var(--code-keyword)' },
    { tag: [tags.number, tags.string], color: 'var(--code-number)' },
    { tag: [tags.atom, tags.special(tags.variableName)], color: 'var(--code-name)' },
    { tag: tags.labelName, color: 'var(--code-label)', fontWeight: '600' },
  ]);

  const look = EditorView.theme({
    '&': { backgroundColor: 'var(--surface-2)', color: 'var(--text)', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '8px' },
    '&.cm-focused': { outline: '2px solid var(--accent)', outlineOffset: '1px' },
    '.cm-scroller': { fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace", lineHeight: '1.5', borderRadius: '8px' },
    '.cm-content': { caretColor: 'var(--text)' },
    '.cm-cursor': { borderLeftColor: 'var(--text)' },
    '.cm-gutters': { backgroundColor: 'var(--surface-2)', color: 'var(--text-muted)', border: 'none', borderRight: '1px solid var(--border)' },
    '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--accent) 8%, transparent)' },
    '.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: 'color-mix(in srgb, var(--accent) 28%, transparent)',
    },
    '.cm-tooltip': { backgroundColor: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: '8px' },
    '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' },
    '.cm-panels': { backgroundColor: 'var(--surface)', color: 'var(--text)' },
    '.cm-word-note': { padding: '6px 10px', maxWidth: '340px', fontFamily: 'system-ui, sans-serif', fontSize: '13px', lineHeight: '1.4' },
    '.cm-word-note small': { display: 'block', color: 'var(--text-muted)' },
  });

  /** The note shown when the pointer rests on a word. */
  const notes = (lang: Language) =>
    hoverTooltip((v, pos) => {
      const line = v.state.doc.lineAt(pos);
      const text = line.text;
      let from = pos - line.from;
      let to = from;
      while (from > 0 && /[\w.]/.test(text[from - 1])) from--;
      while (to < text.length && /[\w.:]/.test(text[to])) to++;
      const help = lookUpWord(text.slice(from, to).replace(/:$/, ''), lang);
      if (!help) return null;
      return {
        pos: line.from + from,
        end: line.from + to,
        above: true,
        create() {
          const dom = document.createElement('div');
          dom.className = 'cm-word-note';
          const kind = document.createElement('small');
          kind.textContent = KIND_LABEL[help.kind];
          const about = document.createElement('div');
          about.textContent = `${help.word}: ${help.about}.`;
          dom.append(kind, about);
          return { dom };
        },
      };
    });

  const suggestions = (lang: Language) =>
    completeFromList(wordsFor(lang).map((w) => ({ label: w.word.replace(/:$/, ''), detail: KIND_LABEL[w.kind], info: w.about })));

  const languageCompartment = new Compartment();
  let lastEmitted = value;
  // Allow Escape followed by Tab/Shift+Tab to leave the editor (avoids WCAG 2.1.2 keyboard trap).
  let tabEscaped = false;
  const tabKeymap = keymap.of([
    {
      key: 'Escape',
      run() {
        tabEscaped = true;
        return false;
      },
    },
    {
      key: 'Tab',
      run(target) {
        if (tabEscaped) {
          tabEscaped = false;
          return false;
        }
        return indentWithTab.run!(target);
      },
      shift(target) {
        if (tabEscaped) {
          tabEscaped = false;
          return false;
        }
        return indentWithTab.shift!(target);
      },
    },
  ]);

  function languageExtensions(langName: Language) {
    const lang = StreamLanguage.define(langName === 'asm' ? assembly : basic);
    return [lang, lang.data.of({ autocomplete: suggestions(langName) }), notes(langName)];
  }

  onMount(() => {
    lastEmitted = value;
    view = new EditorView({
      parent: holder,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          tabKeymap,
          EditorView.contentAttributes.of({ 'aria-label': 'Program editor. Press Escape then Tab to move focus out.' }),
          EditorView.domEventHandlers({
            keydown(e) {
              if (e.key !== 'Escape' && e.key !== 'Tab' && e.key !== 'Shift') tabEscaped = false;
            },
            blur() {
              tabEscaped = false;
            },
          }),
          languageCompartment.of(languageExtensions(language)),
          syntaxHighlighting(colours),
          lintGutter(),
          look,
          // Assembly is laid out with tabs; batari Basic with spaces.
          EditorState.tabSize.of(8),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              const next = update.state.doc.toString();
              lastEmitted = next;
              value = next;
            }
          }),
        ],
      }),
    });
    return () => {
      view?.destroy();
      view = null;
    };
  });

  // Switch highlighting/tooltips in place if the file extension changes, keeping undo history.
  $effect(() => {
    const langName = language;
    if (view) {
      view.dispatch({ effects: languageCompartment.reconfigure(languageExtensions(langName)) });
    }
  });

  // The program was replaced from outside, for example by opening a file.
  $effect(() => {
    const wanted = value;
    if (view && wanted !== lastEmitted && wanted !== view.state.doc.toString()) {
      lastEmitted = wanted;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: wanted } });
    }
  });

  // Mark the lines the compiler complained about.
  $effect(() => {
    if (!view) return;
    const doc = view.state.doc;
    const marks: Diagnostic[] = problems
      .filter((p) => p.line >= 1 && p.line <= doc.lines)
      .map((p) => {
        const line = doc.line(p.line);
        return { from: line.from, to: Math.max(line.to, line.from), severity: 'error' as const, message: p.message };
      });
    view.dispatch(setDiagnostics(view.state, marks));
  });

  /** Puts the cursor on a line and brings it into view. */
  export function goTo(line: number) {
    if (!view) return;
    const target = view.state.doc.line(Math.min(Math.max(1, line), view.state.doc.lines));
    view.dispatch({ selection: { anchor: target.from }, effects: EditorView.scrollIntoView(target.from, { y: 'center' }) });
    view.focus();
  }
</script>

<div class="editor" bind:this={holder}></div>

<style>
  .editor {
    min-width: 0;
  }
  .editor :global(.cm-editor) {
    height: min(62vh, 640px);
  }
</style>
