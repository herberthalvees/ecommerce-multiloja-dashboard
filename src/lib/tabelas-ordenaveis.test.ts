import {valorCelula} from "./tabelas-ordenaveis";
import {test,expect} from "vitest";
test("x",()=>{expect(valorCelula("R$ 1.234,56")).toBe(1234.56);expect(valorCelula("-6.5%")).toBe(-6.5);expect(valorCelula("-R$ 0,39")).toBe(-0.39);expect(valorCelula("Produto A")).toBe("produto a");});
