// pdfmake 0.3 ships no type declarations. These cover only what src/lib/storyPdf.ts uses;
// @types/pdfmake targets 0.2 and would pull in pdfkit's types too.
declare module 'pdfmake/build/pdfmake' {
  const pdfMake: {
    addVirtualFileSystem(vfs: Record<string, string>): void
    createPdf(definition: object): { getBlob(): Promise<Blob> }
  }
  export default pdfMake
}

declare module 'pdfmake/build/vfs_fonts' {
  const vfs: Record<string, string>
  export default vfs
}
