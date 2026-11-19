import type { Metadata } from 'next';
import styles from './assistant.module.css';
export const metadata: Metadata = { title: 'AI Travel Assistant' };
export default function AssistantPage() {
  return <main id="main" className={styles.assistantPage}>
    <iframe src="/assistant-ui/index.html" title="AI Travel Assistant" className={styles.assistantFrame} />
  </main>;
}
