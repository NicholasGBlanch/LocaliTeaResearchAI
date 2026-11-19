import styles from './world-atlas-page.module.css';
export function WorldAtlasPage(){return <main id="main" data-map-edition="six-country-atlases-2" className={`world-homepage ${styles.worldHomepage}`}><iframe className={styles.worldFrame} src="/maps/world/index.html?v=six-country-atlases-2" title="World and country settlement maps" /></main>;}
