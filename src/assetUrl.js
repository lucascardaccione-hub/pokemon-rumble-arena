// El servidor escribe en index.html una versión calculada con el contenido de assets/.
// Con la versión en la dirección, el navegador guarda cada archivo y no lo vuelve a pedir hasta que cambie.
const version = document.querySelector('meta[name="asset-version"]')?.content || '';

export const assetUrl = (path) => `./assets/${path}${version ? `?v=${version}` : ''}`;
