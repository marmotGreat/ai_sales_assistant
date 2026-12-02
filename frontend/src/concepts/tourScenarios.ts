import { managementScenario } from "./managementScenario";
import { floorPlanScenario } from "./floorPlanScenario";
import { naturalLanguageScenario } from "./naturalLanguageScenario";
import { inquiryToQuoteScenario, type TourScenario } from "./TourScenarioChapter";

export const tourScenarios: Partial<Record<number, TourScenario>> = {
  1: inquiryToQuoteScenario,
  2: floorPlanScenario,
  3: naturalLanguageScenario,
  4: managementScenario,
};
