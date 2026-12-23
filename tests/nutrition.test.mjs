import {test} from "node:test";
import assert from "node:assert/strict";
import {defaultNutritionGoals,goalsOn,nutritionScore,energyBalance,rollingBalance,validGoals} from "../src/lib/nutrition.ts";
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
