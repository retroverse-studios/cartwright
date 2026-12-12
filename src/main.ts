import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { startAi } from './lib/ai';

// Mount immediately so a slow or prompting OS keychain never leaves a blank window;
// AI keys hydrate asynchronously and notify subscribed tabs when ready.
mount(App, { target: document.getElementById('app')! });
void startAi().catch(() => {});
