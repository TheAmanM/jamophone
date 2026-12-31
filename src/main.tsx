import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fredoka'
import '@fontsource-variable/rubik'
import './styles.css'
import { App } from './App'
import { Tooltip } from './components/Tooltip'

createRoot(document.getElementById('root')!).render(
  <div
    className="group fixed inset-0 overflow-hidden bg-background text-sm text-foreground antialiased **:box-border **:focus-visible:outline-2 **:focus-visible:outline-offset-2 **:focus-visible:outline-ring **:focus-visible:outline-solid **:motion-reduce:transition-none"
    style={{ fontFamily: "'Rubik Variable', system-ui, sans-serif" }}
  >
    <App />
    <Tooltip />
  </div>,
)
