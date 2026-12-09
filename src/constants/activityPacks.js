/**
 * Predefined Pokemáticos Activity Packs
 *
 * Ready-to-upload batch for external learning apps.
 * - Statistics MYP5 (Estadi): 2 pts per completed consistency counter (5 activities, 10 pts)
 */

export const PREDEFINED_ACTIVITY_PACKS = {
  estadi: {
    id: "estadi",
    label: "Statistics MYP5 Completed Counters (Estadi · 5 activities · 10 pts)",
    sourceId: "Estadi",
    activities: [
      {
        sourceId: "Estadi",
        activityId: "cstRvC",
        name: "Statistics: 🔁 Error Review (5/5 Complete)",
        description: "Complete all 5 error reviews: spot a mistake, review the method, and fix it on a new attempt.",
        pointsAwarded: 2,
        rewardType: "points",
        cardId: "",
        isActive: true,
      },
      {
        sourceId: "Estadi",
        activityId: "cstPsC",
        name: "Statistics: 💡 Thoughtful Hint Use (5/5 Complete)",
        description: "Complete all 5 thoughtful hint uses applied in subsequent correct attempts.",
        pointsAwarded: 2,
        rewardType: "points",
        cardId: "",
        isActive: true,
      },
      {
        sourceId: "Estadi",
        activityId: "cstRtC",
        name: "Statistics: 📅 Return Across Sessions (3/3 Complete)",
        description: "Complete all 3 returns across distinct sessions on a competence or case file.",
        pointsAwarded: 2,
        rewardType: "points",
        cardId: "",
        isActive: true,
      },
      {
        sourceId: "Estadi",
        activityId: "cstInC",
        name: "Statistics: 📝 Conclusions Saved (6/6 Complete)",
        description: "Complete all 6 saved short conclusions compared against the model explanation.",
        pointsAwarded: 2,
        rewardType: "points",
        cardId: "",
        isActive: true,
      },
      {
        sourceId: "Estadi",
        activityId: "cstCoC",
        name: "Statistics: 🔍 Interpretation Corrected (4/4 Complete)",
        description: "Complete all 4 evidence-led corrections of mistaken interpretations.",
        pointsAwarded: 2,
        rewardType: "points",
        cardId: "",
        isActive: true,
      },
    ],
  },
};
