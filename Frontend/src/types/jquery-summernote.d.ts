declare global {
  interface Window {
    jQuery: JQueryStatic;
  }

  interface JQuery<TElement = HTMLElement> {
    summernote(options: {
      placeholder?: string;
      height?: number;
      disableDragAndDrop?: boolean;
      toolbar?: Array<[string, string[]]>;
      callbacks?: {
        onChange?: (html: string) => void;
        onImageUpload?: (files: File[]) => void | Promise<void>;
      };
    }): JQuery<TElement>;
    summernote(action: "code"): string;
    summernote(action: "code", html: string): JQuery<TElement>;
    summernote(action: "insertImage", url: string): JQuery<TElement>;
    summernote(action: "destroy"): JQuery<TElement>;
  }
}

export {};
