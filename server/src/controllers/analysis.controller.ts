import { Request, Response } from 'express';
import { queryMealsForAnalysis } from '../service/analysis.service';

export async function analyzeMeals(req: Request, res: Response): Promise<void> {
  console.log(req.body)
  try {
    const { query } = req.body;

    if (!query) {
      res.status(400).json({ error: 'Query is required' })
    }

    const result = await queryMealsForAnalysis(query);
    res.status(200).json(result);
  } catch (err) {
    console.log('Error analyzing meals', err)
    res.status(500).json({ error: 'Failed to analyze meals' })
  }
}