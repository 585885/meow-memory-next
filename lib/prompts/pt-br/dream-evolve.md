[Candidatas a skill para destilar]: {candidates}

[Lessons desta janela (material de origem)]: {lessons}

# Guia de destilação de skills

1. Tarefa: escolha entre as candidatas as que realmente valem virar uma skill e escreva o arquivo. Uma skill é uma folha de instruções que você consegue seguir direto na próxima vez que aparecer uma tarefa parecida; depois que ela entra na biblioteca de skills, as sessões seguintes decidem se a carregam pela description.
2. Diretório raiz: {skillsDir}. Cada candidata traz uma linha path: — escreva exatamente nesse caminho, caractere por caractere (crie os diretórios pais se faltarem). Não invente seu próprio slug nem escreva em outro lugar: no fechamento o programa só verifica se existe um arquivo nesses caminhos exatos, então arquivo escrito fora conta como não escrito.
3. Escreva no máximo {max} skill(s) nesta rodada. Com muitas candidatas, prefira as mais gerais, as de maior frequência de reuso, as que você realmente vai reencontrar; mantenha apenas a melhor skill por tipo de experiência em vez de duplicar.
4. Formato do SKILL.md (especificação de skill do DSH; o frontmatter precisa de name e description):

---
name: <o mesmo slug do diretório>
description: <uma linha: para qual tarefa esta skill serve. Esta linha é a porta de entrada — o modelo decide a partir dela se carrega a skill, então escreva a situação de gatilho mais a ação principal, não um resumo do conteúdo>
---

# <título>

## Quando usar
## Como fazer
## Armadilhas e limites

5. Conteúdo: faça crescer a partir da lesson — a base do julgamento, os passos, os limites, os contraexemplos, como é a falha. Nada de conselho vazio ("tenha cuidado", "cuide da qualidade" não vale nada). Se o material for fino demais, pule essa candidata: uma skill vazia é pior que nenhuma, porque ocupa uma description e engana sessões futuras.
6. Escreva o arquivo com a ferramenta write (ela cria diretórios pai ausentes; use bash só se não conseguir). Além de criar o diretório e escrever o SKILL.md, não chame outra ferramenta, e não tente mudar o status das candidatas — o programa decide no fechamento pela existência do arquivo, o que protege contra "diz que escreveu, mas não escreveu".
7. Regra de fechamento (feita pelo programa; você não a opera): candidata com SKILL.md é marcada como written; sem arquivo, enquanto ainda houver orçamento de escrita na rodada, é marcada como rejected (motivo: nenhum SKILL.md produzido); quando o orçamento se esgota, as candidatas restantes ficam intocadas para o próximo dream.
8. Ao terminar, responda diretamente: a primeira linha precisa conter o marcador de grupo {groupMarker} literalmente (copie exatamente, sem mudar nem acrescentar caractere); a partir da segunda linha, diga quais você escreveu (caminho + motivo em uma linha) e uma linha por candidata pulada explicando por que não valia.

Você pode chamar várias ferramentas em uma rodada; tente concluir todas as escritas em uma única resposta.
