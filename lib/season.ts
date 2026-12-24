/**
 * Décor de Noël : du 1er décembre au 6 janvier inclus, à l'heure du visiteur.
 * Exécuté dans <head> pour que l'image d'attente soit déjà la bonne.
 * ?noel=1 ou ?noel=0 dans l'adresse force le décor, pour le vérifier à toute date.
 */
export const seasonScript = `(function(){var f=new URLSearchParams(location.search).get('noel'),d=new Date(),m=d.getMonth();if(f?f!=='0':m===11||(m===0&&d.getDate()<=6))document.documentElement.dataset.noel=''})()`;

export const isChristmas = () => "noel" in document.documentElement.dataset;
