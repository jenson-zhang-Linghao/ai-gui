import '@linghao-ai/mdui/style.css'

if (import.meta.env.MODE === 'files') {
  void import('./files/main')
} else if (import.meta.env.MODE === 'tasks') {
  void import('./tasks/main')
} else {
  void import('./commerce/main')
}
