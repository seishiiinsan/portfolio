/**
 * Les fêtes de la rue. Pour en ajouter une :
 *  1. une ligne ici, avec ses dates (mois, jour) à l'heure du visiteur, bornes incluses ;
 *     ou, pour une fête mobile, un nombre de jours autour du dimanche de Pâques ;
 *  2. son temps ici (SEASON_SKY) et son décor dans components/world/World.tsx (DECOR), chargé seulement à ce moment-là ;
 *  3. son écran de chargement dans app/globals.css ([data-season="…"] .loader).
 * Quand deux fêtes se chevauchent, la première de la liste l'emporte.
 */
type Season = { id: string } & ({ from: [number, number]; to: [number, number] } | { easter: [number, number] });

const SEASONS = [
  { id: "nouvel-an", from: [12, 31], to: [1, 1] },
  { id: "noel", from: [12, 1], to: [1, 6] },
  { id: "saint-valentin", from: [2, 7], to: [2, 14] },
  { id: "paques", easter: [-7, 1] },
  { id: "cerisiers", from: [3, 20], to: [4, 14] },
  { id: "halloween", from: [10, 20], to: [11, 1] },
] as const satisfies readonly Season[];

export type SeasonId = (typeof SEASONS)[number]["id"];

/**
 * Exécuté dans <head> : l'écran de chargement a le bon décor dès la première image.
 * ?fete=noel dans l'adresse montre une fête hors saison, ?fete=aucune la rue ordinaire.
 */
export const seasonScript = `(function(list){
var now=new Date(),y=now.getFullYear(),today=(now.getMonth()+1)*100+now.getDate();
function easter(){var a=y%19,b=y/100|0,c=y%100,h=(19*a+b-(b/4|0)-((b-((b+8)/25|0)+1)/3|0)+15)%30,l=(32+2*(b%4)+2*(c/4|0)-h-c%4)%7,m=(a+11*h+22*l)/451|0,n=h+l-7*m+114;return new Date(y,(n/31|0)-1,n%31+1)}
function on(s){if(s.easter){var d=Math.round((new Date(y,now.getMonth(),now.getDate())-easter())/864e5);return d>=s.easter[0]&&d<=s.easter[1]}
var f=s.from[0]*100+s.from[1],t=s.to[0]*100+s.to[1];return f<=t?today>=f&&today<=t:today>=f||today<=t}
var asked=new URLSearchParams(location.search).get('fete'),s=list.filter(function(s){return asked?s.id===asked:on(s)})[0];
if(s)document.documentElement.dataset.season=s.id})(${JSON.stringify(SEASONS)})`;

/**
 * Le temps et le ciel que chaque fête impose. `night` : elle se vit de nuit, quelle que soit l'heure ;
 * les autres suivent l'heure du visiteur. `sky` : clarté du ciel.
 */
export const SEASON_SKY: Record<SeasonId, { weather: "neige" | "sec" | "pluie"; sky: number; night?: boolean }> = {
  "nouvel-an": { weather: "sec", sky: 0.16, night: true },
  noel: { weather: "neige", sky: 1 },
  "saint-valentin": { weather: "sec", sky: 0.8 },
  paques: { weather: "sec", sky: 1.1 },
  cerisiers: { weather: "sec", sky: 1 },
  halloween: { weather: "pluie", sky: 0.3, night: true },
};

export const getSeason = () => document.documentElement.dataset.season as SeasonId | undefined;
