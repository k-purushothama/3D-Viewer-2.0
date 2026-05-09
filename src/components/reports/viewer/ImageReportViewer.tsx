import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import styles from './ImageReportViewer.module.css';

interface ImageReportViewerProps {
  url: string;
  alt: string;
}

export function ImageReportViewer({ url, alt }: ImageReportViewerProps) {
  return (
    <div className={styles.container}>
      <TransformWrapper
        minScale={0.25}
        maxScale={10}
        initialScale={1}
        centerOnInit
        wheel={{ step: 0.1 }}
        doubleClick={{ mode: 'toggle' }}
        panning={{ velocityDisabled: true }}
      >
        <TransformComponent
          wrapperClass={styles.wrapper}
          contentClass={styles.content}
        >
          <img
            className={styles.image}
            src={url}
            alt={alt}
            draggable={false}
          />
        </TransformComponent>
      </TransformWrapper>
    </div>
  );
}
