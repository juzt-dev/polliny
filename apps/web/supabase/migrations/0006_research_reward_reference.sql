alter table public.research_rewards rename column order_ref to reward_ref;
alter table public.research_rewards
  rename constraint research_rewards_order_ref_key to research_rewards_reward_ref_key;
alter table public.research_rewards
  rename constraint research_rewards_order_ref_check to research_rewards_reward_ref_check;
