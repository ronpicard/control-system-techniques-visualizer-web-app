import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

const template = document.querySelector('#simulator-template')
const root = document.querySelector('#root')

if (!template || !root) {
  throw new Error('Unable to find the simulator mount points.')
}

createRoot(root).render(<App simulatorMarkup={template.innerHTML} />)
