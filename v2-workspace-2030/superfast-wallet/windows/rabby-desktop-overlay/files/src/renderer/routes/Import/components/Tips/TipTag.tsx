import styles from './Tips.module.less';

const TipTag = () => {
  return (
    <div className={styles.TipTag}>
      <div className={styles.container}>
        <img src="superfast-internal://assets/icons/import/tip.svg" alt="tip" />
        <span className={styles.label}>Tips</span>
      </div>
    </div>
  );
};
export default TipTag;
