import {test} from "node:test";
import assert from "node:assert/strict";
import {defaultNutritionGoals,goalsOn,nutritionScore,energyBalance,rollingBalance,validGoals,bodyTrend} from "../src/lib/nutrition.ts";
const old={effectiveFrom:"2026-12-23",goals:defaultNutritionGoals,formulaVersion:1};
const next={...old,effectiveFrom:"2027-01-01",goals:{...old.goals,protein:170}};
test("goals are resolved by consumption date, never retroactively",()=>{
 assert.equal(goalsOn("2026-12-22",[old,next]),undefined);
 assert.equal(goalsOn("2026-12-31",[next,old]).goals.protein,150);
 assert.equal(goalsOn("2027-01-01",[next,old]).goals.protein,170);
});
test("score matches agreed example and caps protein and fiber",()=>{
 assert.equal(nutritionScore([{nutrition:{protein:128,kcal:2180,fiber:28}}],old,true).total,90);
 assert.equal(nutritionScore([{nutrition:{protein:200,kcal:2400,fiber:50}}],old,true).total,100);
 assert.equal(nutritionScore([{nutrition:{protein:150,kcal:2500,fiber:35}}],old,true).total,98);
});
test("missing historic nutrients remain unknown, zero is known",()=>{
 assert.equal(nutritionScore([{nutrition:{protein:100,kcal:2000}}],old,true),null);
 assert.equal(nutritionScore([{nutrition:{protein:100,kcal:2000,fiber:0}}],old,false).provisional,true);
 assert.equal(nutritionScore([{nutrition:{protein:150,kcal:2250,fiber:35}},{}],old,true),null);
});
test("balance excludes unknown or unclosed days from averages",()=>{
 assert.equal(energyBalance([{nutrition:{kcal:2180}}],2540,true).balance,-360);
 assert.equal(energyBalance([{nutrition:{kcal:2180}},{}],2540,true),null);
 assert.deepEqual(rollingBalance([{date:"2026-12-24",balance:-360,provisional:false},{date:"2026-12-25",balance:-100,provisional:true}],"2026-12-25",7),{sum:-360,average:-360,coveredDays:1,window:7});
 assert.equal(validGoals({...defaultNutritionGoals,kcalMin:2500}),false);
});

test("body composition review never invents missing measurements",()=>{
 const a=bodyTrend([{date:"2026-12-01",kg:80,fat:22},{date:"2026-12-26",kg:79,muscle:33}],"2026-12-28");
 assert.equal(a.weight.change,-1);
 assert.equal(a.fat.change,null);
 assert.equal(a.muscle.change,null);
});
test("historical correction uses the goal version effective that day",()=>{
 const meals=[{nutrition:{protein:155,kcal:2250,fiber:35}}];
 assert.equal(nutritionScore(meals,goalsOn("2026-12-31",[old,next]),true).total,100);
 assert.equal(nutritionScore(meals,goalsOn("2027-01-01",[old,next]),true).total,96);
});

import {mergeMissingNutrition} from "../src/lib/coach.ts";
test("manual estimates fill only missing values, preserving zero and known amounts",()=>{
 assert.deepEqual(mergeMissingNutrition({protein:50,fat:10,fiber:0},{protein:30,kcal:550,fat:20,saturatedFat:15,fiber:6,carbs:60}),{protein:50,kcal:550,fat:10,fiber:0,carbs:60});
 assert.deepEqual(mergeMissingNutrition({saturatedFat:12},{fat:8,kcal:400}),{saturatedFat:12,kcal:400});
});
