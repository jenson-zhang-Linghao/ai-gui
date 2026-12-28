import '@linghao-ai/ai-gui/style.css'

if (import.meta.env.MODE === 'tasks') {
  void import('./tasks/main')
} else {
  void import('./commerce/main')
}
