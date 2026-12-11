import { registerRootComponent } from 'expo'
import { App } from './src/App'

// Registration must happen while the bundle evaluates: Expo looks for the `main`
// component as soon as the entry module returns, so a promise continuation is too
// late and the app reports "entry point named main was not registered". The plural
// polyfill therefore loads inside `App`, which holds its first render until it is
// ready, instead of delaying this call.
registerRootComponent(App)
