// The draft, live armory, local trigger and match authority all use this
// data-only catalog. A comparison should not pull in the world simulation.
const chassis = [
  ['pistol','Service pistol',0,24,72,360,15,60,1.7,18,'sidearm'],
  ['heavy','Heavy pistol',500,40,100,225,7,35,2.2,16,'sidearm'],
  ['smg','Compact SMG',1250,20,54,800,28,112,2,14,'primary'],
  ['scatter','Scattergun',1450,13,17,90,6,30,2.6,7,'primary'],
  ['carbine','Carbine',1850,26,78,600,25,100,2.1,24,'primary'],
  ['rifle','Service rifle',2400,34,100,400,24,96,2.4,26,'primary'],
  ['support','Support rifle',3000,25,75,540,48,144,3.7,30,'primary'],
  ['marksman','Marksman rifle',3950,79,150,85,5,25,2.9,55,'primary']
];

export const WEAPONS = Object.freeze(Object.fromEntries(chassis.map(
  ([id,name,price,torso,head,rpm,mag,reserve,reload,range,slot]) =>
    [id,Object.freeze({id,name,price,torso,head,rpm,mag,reserve,reload,range,slot})]
)));

const singleShot=new Set(['pistol','heavy','scatter','marksman']);
export const semiAutomatic=id=>singleShot.has(id);
